// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests a sector's write (docs/designs/own-roms/dos1541.md, section "Writing a sector") on the test machine's drive
// alone: `write_sector` is called in its CPU, and `d64FromDisk` of the test machine gives what the disk then holds.

import assert from 'node:assert/strict';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { NO_BYTE, d64FromDisk, diskFromD64, encodeGcr } from './c64sim/gcr.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { callDrive, dosLabel } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { sectorsOnTrack } from './d64-write.mjs';
import { romTest as test } from './test-needs.mjs';

const RAW = 0x0300;
const CHANNEL = 0x0600;
const SIZE = 256;
// A ring of `diskFromD64` holds each sector in 363 bytes: a sync mark of 5, the header's 10, a gap of 9, a sync mark
// of 5, the data block's 325 and a gap of 9. The head is switched in the first gap's last cell and in the second's
// first, and the test machine leaves no byte in a cell that the head both read and wrote in (simulator.md, "Drive").
const SECTOR = 363;
const HEADER = 5;
const BLOCK = 29;
const SWITCHED = [23, 354];
// The cycles within which the drive serves ATN, those the interrupts may stay off for a write, by ADR-1018, and those
// one call of `write_sector` gets, with room.
const LEAVES = 500;
const STRETCH = 11168;
const WRITES = 5000000;

const image = sampleDisk();
const DATA = Uint8Array.from({ length: SIZE }, (_, index) => (index * 7 + 3) & 0xff);

function runTo(drive, name) {
  const at = dosLabel(name);
  const end = drive.cycles + WRITES;
  while (drive.cpu.pc !== at) {
    assert.ok(drive.cycles < end, `the drive comes to ${name}`);
    drive.step();
  }
}

// A drive that has run to its main loop, with the sample disk in it and that disk's id, SD, its second byte first, as
// a read of track 18, sector 0 leaves it.
function driveReady() {
  const drive = new Drive1541({ rom: loadRoms('c64-roms').drive, disk: diskFromD64(image) });
  drive.reset();
  runTo(drive, 'main');
  drive.ram.set([0x44, 0x53], dosLabel('disk_id'));
  return drive;
}

// Makes the 256 bytes `data` at `buffer` the job of a write of the sector, with nothing of it encoded.
function give(drive, track, sector, buffer = CHANNEL, data = DATA) {
  const { ram } = drive;
  ram.set(data, buffer);
  ram[dosLabel('job_track')] = track;
  ram[dosLabel('job_sector')] = sector;
  ram[dosLabel('job_buffer')] = buffer & 0xff;
  ram[dosLabel('job_buffer') + 1] = buffer >> 8;
  ram[dosLabel('encode_left')] = dosLabel('ENCODE_ALL');
}

// Calls `write_sector` for the job as it stands: its carry, its cycles, the times the head wrote, the cycle of the call
// at which it first did, the most cycles the interrupts were off at a time, from the instruction that turns them off,
// and the status with its track and its sector. `after(writes)` runs each time the head reads again.
function write(drive, after = () => {}) {
  const { cpu, ram, via2 } = drive;
  const start = drive.cycles;
  const step = drive.step.bind(drive);
  let [writes, first, held, since, writing] = [0, null, 0, 0, false];
  drive.step = () => {
    const [before, off] = [drive.cycles, cpu.i];
    const taken = step();
    if (!off && cpu.i) since = before;
    if (off && !cpu.i) held = Math.max(held, drive.cycles - since);
    if (via2.cb2 === false) first ??= drive.cycles - start;
    else if (writing) after(writes += 1);
    writing = via2.cb2 === false;
    return taken;
  };
  try {
    const { carry, cycles } = callDrive({ drive }, dosLabel('write_sector'), {}, WRITES);
    const status = ['status', 'status_track', 'status_sector'].map((name) => ram[dosLabel(name)]);
    return { carry, cycles, writes, first, held, status };
  } finally {
    delete drive.step;
  }
}

// The image `from` with the sector's 256 bytes replaced.
function imageWith(from, track, sector, data) {
  let sectors = sector;
  for (let before = 1; before < track; before += 1) sectors += sectorsOnTrack(before);
  const made = from.slice();
  made.set(data, sectors * SIZE);
  return made;
}

test("write_sector writes a sector of each bit rate, from a channel's buffer and in place, and no more", () => {
  const drive = driveReady();
  const { cpu, ram } = drive;
  let holds = image;
  const switched = [];
  for (const [track, sector] of [[1, 0], [17, 20], [18, 1], [24, 18], [25, 17], [30, 0], [31, 16], [35, 5]]) {
    for (const buffer of [CHANNEL, RAW]) {
      const of = `track ${track} sector ${sector} from ${buffer.toString(16)}`;
      const data = DATA.map((byte) => byte ^ track ^ (buffer >> 8));
      give(drive, track, sector, buffer, data);
      cpu.i = buffer === RAW;
      const { carry, writes, held, status } = write(drive);
      assert.deepEqual([carry, writes, cpu.i], [false, 1, true], `one write, and the interrupts off, ${of}`);
      assert.deepEqual(status, [73, 0, 0], `the status stays, ${of}`);
      if (buffer === CHANNEL) {
        assert.ok(held > LEAVES && held <= STRETCH, `the interrupts are off for ${held} cycles, ${of}`);
      }
      holds = imageWith(holds, track, sector, data);
      assert.deepEqual(d64FromDisk(drive.disk), holds, `the disk decodes, ${of}`);
      // Cell for cell the disk is what `diskFromD64` lays for the image, but for the cells the head was switched in.
      const rings = diskFromD64(holds);
      switched.push(...SWITCHED.map((cell) => [track - 1, sector * SECTOR + cell]));
      for (const [ring, cell] of switched) rings[ring][cell] = NO_BYTE;
      assert.deepEqual(drive.disk, rings, `the cells of the disk, ${of}`);
      if (buffer === CHANNEL) assert.deepEqual(ram.slice(CHANNEL, CHANNEL + SIZE), data, 'the buffer keeps its bytes');
    }
  }
});

// The errors have the numbers the Commodore 1541 Disk Drive User's Guide gives them in Appendix B, pages 53 and 54: 20
// for a header that isn't found, 21 for no sync mark, 25 for a write that differs from the drive's memory, 26 for a
// protected disk, 27 for an error in a header and 29 for a disk id that doesn't match:
// https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore
test('write_sector answers error 26 for a protected disk and writes nothing', () => {
  const drive = driveReady();
  drive.writeProtected = true;
  give(drive, 18, 1);
  const { carry, writes, status } = write(drive);
  assert.deepEqual([carry, writes, status], [true, 0, [26, 18, 1]]);
});

test('write_sector tries a write whose read-back differs up to 5 times, then answers error 25', () => {
  for (const bad of [2, 5]) {
    const drive = driveReady();
    give(drive, 18, 1);
    // A byte of the block differs on the disk after each of the first `bad` writes.
    const { carry, writes, status } = write(drive, (count) => {
      if (count <= bad) drive.disk[17][SECTOR + BLOCK + 100] ^= 0x01;
    });
    assert.deepEqual([carry, writes], [bad === 5, Math.min(bad + 1, 5)], `${bad} writes that differ`);
    if (carry) assert.deepEqual(status, [25, 18, 1]);
    else assert.deepEqual(d64FromDisk(drive.disk), imageWith(image, 18, 1, DATA), 'the last write stands');
  }
});

test('write_sector answers error 29 for a disk with another id than the drive holds, and writes nothing', () => {
  for (const id of [[0x00, 0x00], [0x37, 0x58]]) {
    const drive = driveReady();
    drive.ram.set(id, dosLabel('disk_id'));
    give(drive, 18, 1);
    const { carry, writes, status } = write(drive);
    assert.deepEqual([carry, writes, status], [true, 0, [29, 18, 1]], `the id ${id}`);
  }
});

// What a write that finds no header answers, as a read does. Each fault is its error, the job's track and sector, and
// what is done to the drive before the write, which may return what to do once the head has written.
const FAULTS = [
  ['a sector the track does not have', 20, 18, 19, () => {}],
  ['a track the disk does not have', 20, 36, 0, () => {}],
  ['no disk', 74, 18, 1, (drive) => {
    drive.disk = null;
  }],
  ['five headers of the sector with a wrong checksum', 27, 18, 1, (drive) => {
    const header = encodeGcr([0x08, 0xff, 1, 18, 0x44, 0x53, 0x0f, 0x0f]);
    for (let at = 0; at < 5; at += 1) drive.disk[17].set(header, at * SECTOR + HEADER);
  }],
  ["the sector's one header with a wrong checksum", 27, 18, 1, (drive) => {
    drive.disk[17].set(encodeGcr([0x08, 0xff, 1, 18, 0x44, 0x53, 0x0f, 0x0f]), SECTOR + HEADER);
  }],
  ['a disk taken out once the block is written', 21, 18, 1, (drive) => () => {
    drive.disk = null;
  }],
];

test('write_sector answers the errors 20, 21, 27 and 74 as a read does, with the track and the sector', () => {
  for (const [name, error, track, sector, prepare] of FAULTS) {
    const drive = driveReady();
    give(drive, track, sector);
    const after = prepare(drive);
    const { carry, writes, status } = write(drive, after);
    assert.deepEqual([carry, writes, status], [true, after ? 1 : 0, [error, track, sector]], name);
  }
});

test('write_sector finds the head on another track than it counts, steps to the right one and writes there', () => {
  const drive = driveReady();
  give(drive, 18, 1);
  write(drive);
  drive.ram[dosLabel('head_track')] = 17;
  give(drive, 18, 2);
  const { carry, writes } = write(drive);
  assert.deepEqual([carry, writes, drive.halfTrack], [false, 1, 34]);
  assert.deepEqual(d64FromDisk(drive.disk), imageWith(imageWith(image, 18, 1, DATA), 18, 2, DATA));
});

test("a bad header of another track leaves write_sector's error for a missing header at 20", () => {
  const drive = driveReady();
  const { ram } = drive;
  give(drive, 10, 0);
  assert.equal(write(drive).carry, false);
  // The head stands on track 10 and the drive counts 11. On 10 the header of sector 1 is bad once and then right, so
  // the head steps to 11, where the header of sector 1 has gone.
  ram[dosLabel('head_track')] = 11;
  const at = SECTOR + HEADER;
  const right = drive.disk[9].slice(at, at + 10);
  drive.disk[9].set(encodeGcr([0x08, 0xff, 1, 10, 0x44, 0x53, 0x0f, 0x0f]), at);
  drive.disk[10].fill(0x55, SECTOR, at + 10);
  const bad = dosLabel('bad_headers');
  const step = drive.step.bind(drive);
  drive.step = () => {
    if (ram[bad] === 1) drive.disk[9].set(right, at);
    return step();
  };
  give(drive, 11, 1);
  const { carry, writes, status } = write(drive);
  assert.deepEqual([carry, writes, status], [true, 0, [20, 11, 1]], 'the error is 20, on track 11');
  assert.equal(drive.halfTrack, 20);
});

// The last byte of a read-back is compared with the interrupts off, so a block that is whole returns with them off
// (ADR-1057). When that byte differs, the try ends as any other, with the caller's interrupts.
test("a read-back whose last byte differs ends its try with the caller's interrupts", () => {
  for (const off of [false, true]) {
    const drive = driveReady();
    const { cpu, via2 } = drive;
    give(drive, 18, 1);
    cpu.i = off;
    cpu.pc = dosLabel('write_sector');
    const end = drive.cycles + WRITES;
    for (const writing of [true, false]) {
      while ((via2.cb2 === false) !== writing) {
        assert.ok(drive.cycles < end, 'the head writes the block and reads again');
        drive.step();
      }
    }
    // The block's last byte differs on the disk before its read-back.
    drive.disk[17][SECTOR + BLOCK + 324] ^= 0x01;
    runTo(drive, 'write_last_differs');
    assert.equal(cpu.i, true, 'the last byte is compared with the interrupts off');
    drive.step();
    assert.deepEqual([cpu.pc, cpu.i], [dosLabel('write_try_ends'), off], "the try ends with the caller's interrupts");
  }
});

// ATN goes low `cycles` cycles into a write in place, and the cycles the drive takes to serve it are returned. It
// serves ATN within the 500 cycles of any other time, counted from the end of the stretch when the interrupts are off
// for one, and the head reads when it does. `write_sector` is then called again with the job as it was, and leaves the
// disk of a write that ATN did not drop.
function dropped(cycles, whole) {
  const drive = driveReady();
  const { bus, cpu, via2 } = drive;
  give(drive, 18, 1, RAW);
  cpu.i = false;
  cpu.pc = dosLabel('write_sector');
  const start = drive.cycles;
  while (drive.cycles - start < cycles) drive.step();
  bus.c64Atn = true;
  drive.watchBus();
  const low = drive.cycles;
  let [held, from] = [cpu.i, low];
  while ((drive.read(0x1800) & 0x10) === 0) {
    const waited = drive.cycles - from;
    assert.ok(waited < (held ? STRETCH : LEAVES), `ATN waits ${waited} cycles, ${cycles} cycles into the write`);
    drive.step();
    if (held && !cpu.i) [held, from] = [false, drive.cycles];
  }
  const took = drive.cycles - low;
  assert.deepEqual([via2.cb2, via2.ddra], [true, 0x00], `the head reads when ATN is served, ${cycles} cycles in`);
  bus.c64Atn = false;
  drive.watchBus();
  runTo(drive, 'main_idle');
  const { carry, status } = write(drive);
  assert.deepEqual([carry, status], [false, [73, 0, 0]], `the write made again, ATN ${cycles} cycles in`);
  assert.deepEqual(drive.disk, whole, `the same disk, ATN ${cycles} cycles into the write`);
  return took;
}

test('ATN low during a write: it waits while the head writes, and the write made again leaves the same disk', () => {
  const drive = driveReady();
  give(drive, 18, 1, RAW);
  drive.cpu.i = false;
  const { cycles, first, held } = write(drive);
  // Every 49,999th cycle of the write, and every 997th from before the header to the end of the stretch. The write's
  // last 100 cycles are left out: the interrupts are off there for the return, and the caller serves ATN.
  const moments = [];
  for (let at = 0; at < cycles - 100; at += 49999) moments.push(at);
  for (let at = first - 1000; at < first + held; at += 997) moments.push(at);
  const took = moments.map((at) => dropped(at, drive.disk));
  assert.ok(Math.min(...took) < LEAVES, 'ATN outside the stretch is served at once');
  assert.ok(Math.max(...took) > STRETCH / 2, 'ATN early in the stretch waits for most of it');
});
