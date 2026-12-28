// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests a track's write (docs/designs/own-roms/dos1541.md, section "Writing a track") on the test machine's drive
// alone: `write_track` is called in its CPU, and the disk's rings give what the track then holds.

import assert from 'node:assert/strict';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { NO_BYTE, blankDisk, byteTime, diskFromD64, encodeGcr, sectorsOfRing } from './c64sim/gcr.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { callDrive, dosLabel } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { sectorsOnTrack } from './d64-write.mjs';
import { romTest as test } from './test-needs.mjs';

// A sector is 363 bytes: a sync mark of 5, the header's 10, a gap of 9, a sync mark of 5, the data block's 325 and a
// gap of 9. 512 bytes go in front of sector 0 (ADR-1019). HEADER and BLOCK are the places of a sector's header and of
// its data block.
const SECTOR = 363;
const LEAD = 512;
const HEADER = 5;
const BLOCK = 29;
// The id the tracks get, its second byte first, as `disk_id` holds it; the sample disk's is SD.
const ID = [0x43, 0x4e];
// The cycles within which the drive serves ATN outside a track's write, and those one call of `write_track` gets, with
// room.
const LEAVES = 500;
const WRITES = 5000000;

const image = sampleDisk();

// The cycles of a track's bytes, 207,452 to 213,856 (ADR-1019).
const stretch = (track) => (LEAD + sectorsOnTrack(track) * SECTOR) * byteTime(track);

function runTo(drive, name) {
  const at = dosLabel(name);
  const end = drive.cycles + WRITES;
  while (drive.cpu.pc !== at) {
    assert.ok(drive.cycles < end, `the drive comes to ${name}`);
    drive.step();
  }
}

// A drive that has run to its main loop with `disk` in it, the sample disk's unless one is given, and the disk as it
// was put in.
function driveReady(disk = diskFromD64(image)) {
  const drive = new Drive1541({ rom: loadRoms('c64-roms').drive, disk });
  drive.reset();
  runTo(drive, 'main');
  return { drive, was: structuredClone(disk) };
}

// Makes the track the job, with the id and with nothing of the data block encoded.
function give(drive, track) {
  const { ram } = drive;
  ram[dosLabel('job_track')] = track;
  ram.set(ID, dosLabel('disk_id'));
  ram[dosLabel('encode_left')] = dosLabel('ENCODE_ALL');
}

// Calls `write_track` for the job as it stands: its carry, its cycles, the times the head wrote, the cycle of the call
// at which it first did, the most cycles the interrupts were off at a time, from the instruction that turns them off,
// and the status with its track and its sector. `after(writes, cut)` runs each time the head reads again, with the
// cell it was switched in.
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
    else if (writing) after(writes += 1, drive.position);
    writing = via2.cb2 === false;
    return taken;
  };
  try {
    const { carry, cycles } = callDrive({ drive }, dosLabel('write_track'), {}, WRITES);
    const status = ['status', 'status_track', 'status_sector'].map((name) => ram[dosLabel(name)]);
    return { carry, cycles, writes, first, held, status };
  } finally {
    delete drive.step;
  }
}

// The cell of the ring, of `length` cells, at which `sector` begins, when the head was switched back in the cell `cut`:
// the track's sectors end in that cell.
const sectorAt = (track, length, cut, sector) => cut + 1 + length - (sectorsOnTrack(track) - sector) * SECTOR;

// Fails unless the disk holds the track as a format lays it, cell for cell, and every other track as it was: the
// sectors from 0 up, each with the id in its header and 256 zeros, the last one's gap ending in the one cell that
// holds no byte, since the head was switched in it, and in front of sector 0 what the ring has more than its sectors,
// `$55` of the 512 bytes the write began with.
function holdsTrack(drive, track, was, of) {
  const ring = drive.disk[track - 1];
  const cut = ring.indexOf(NO_BYTE);
  const block = new Uint8Array(260);
  block[0] = 0x07;
  const cells = [];
  for (let sector = 0; sector < sectorsOnTrack(track); sector += 1) {
    const header = [0x08, sector ^ track ^ ID[0] ^ ID[1], sector, track, ...ID, 0x0f, 0x0f];
    cells.push(...new Array(5).fill(0xff), ...encodeGcr(header), ...new Array(9).fill(0x55));
    cells.push(...new Array(5).fill(0xff), ...encodeGcr(block), ...new Array(9).fill(0x55));
  }
  cells[cells.length - 1] = NO_BYTE;
  const laid = new Uint8Array(ring.length).fill(0x55);
  cells.forEach((byte, at) => {
    laid[(sectorAt(track, ring.length, cut, 0) + at) % ring.length] = byte;
  });
  assert.deepEqual(ring, laid, `the cells of the track, ${of}`);
  drive.disk.forEach((other, at) => {
    if (at !== track - 1) assert.deepEqual(other, was[at], `track ${at + 1} is as it was, ${of}`);
  });
}

test('write_track writes a track of each bit rate, over a blank track and over one of another id, and no other', () => {
  for (const [kind, disk] of [['blank', blankDisk()], ['sample', diskFromD64(image)]]) {
    const { drive, was } = driveReady(disk);
    const { cpu } = drive;
    // The first homes the head, whose place the drive doesn't know, and the others step from the track before. Every
    // other call, one of each bit rate, has the interrupts on, which shows how long the write has them off. The calls
    // between have them off, and the write never turns them on, so no stretch of theirs ends and `held` stays 0.
    for (const [index, track] of [31, 35, 1, 17, 18, 24, 25, 30].entries()) {
      const of = `track ${track} of the ${kind} disk`;
      give(drive, track);
      cpu.i = index % 2 === 1;
      const { carry, writes, held, status } = write(drive);
      assert.deepEqual([carry, writes, cpu.i], [false, 1, true], `one write, and the interrupts are off, ${of}`);
      assert.deepEqual([status, drive.halfTrack], [[73, 0, 0], (track - 1) * 2], `the status and the head, ${of}`);
      const [most, time] = [stretch(track), byteTime(track)];
      const within = index % 2 === 1 ? held === 0 : held > most - 2 * time && held <= most;
      assert.ok(within, `the interrupts are off for ${held} cycles, ${of}`);
      holdsTrack(drive, track, was, of);
      const sectors = sectorsOfRing(drive.disk[track - 1]);
      assert.equal(sectors.length, sectorsOnTrack(track), `the sectors, ${of}`);
      for (const { id2, id1, data, error } of sectors) {
        assert.deepEqual([id2, id1, error, data], [...ID, null, new Uint8Array(256)], `a sector decodes, ${of}`);
      }
      was[track - 1] = drive.disk[track - 1].slice();
    }
  }
});

// The errors have the numbers the Commodore 1541 Disk Drive User's Guide gives them in Appendix B, pages 53 and 56: 20
// for a header that isn't found, 25 for a write that differs from the drive's memory and 74 for a drive that isn't
// ready: https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore
test('write_track answers error 20 for a track the disk does not have, and writes nothing', () => {
  for (const track of [0, 36]) {
    const { drive } = driveReady();
    give(drive, track);
    const { carry, writes, status } = write(drive);
    assert.deepEqual([carry, writes, status, drive.cpu.i], [true, 0, [20, track, 0], true], `track ${track}`);
  }
});

test('write_track answers error 74, with sector 0, when no sync mark follows the write, and does not try again', () => {
  // The track holds no mark once it is written, and the drive holds no disk.
  for (const lose of [(drive) => () => drive.disk[17].fill(0x55), (drive) => void (drive.disk = null)]) {
    const { drive } = driveReady(blankDisk());
    give(drive, 18);
    const { carry, writes, status } = write(drive, lose(drive));
    assert.deepEqual([carry, writes, status, drive.cpu.i], [true, 1, [74, 18, 0], true]);
  }
});

test('write_track writes a track whose read-back differs up to 5 times, then answers error 25 with the sector', () => {
  // A byte differs on the disk after each of the first `bad` writes: in a header, in a data block, and a block's last.
  for (const [track, sector, cell] of [[1, 20, HEADER + 9], [18, 0, BLOCK + 100], [31, 16, BLOCK + 324]]) {
    for (const bad of [2, 5]) {
      const { drive, was } = driveReady();
      const ring = drive.disk[track - 1];
      give(drive, track);
      const { carry, writes, status } = write(drive, (count, at) => {
        if (count <= bad) ring[(sectorAt(track, ring.length, at, sector) + cell) % ring.length] ^= 0x01;
      });
      const of = `${bad} writes that differ in cell ${cell} of track ${track}, sector ${sector}`;
      assert.deepEqual([carry, writes, drive.cpu.i], [bad === 5, Math.min(bad + 1, 5), true], of);
      if (carry) assert.deepEqual(status, [25, track, sector], of);
      else holdsTrack(drive, track, was, of);
    }
  }
});

test('a sync mark of the read-back that does not come ends the try: write_track writes the track again', () => {
  const { drive, was } = driveReady(blankDisk());
  const { ram } = drive;
  give(drive, 25);
  // The disk loses its marks once sector 0 is read back, and the next write lays them again.
  const step = drive.step.bind(drive);
  let [written, lost] = [false, false];
  drive.step = () => {
    if (written && !lost && ram[dosLabel('job_sector')] === 1) {
      drive.disk[24].fill(0x55);
      lost = true;
    }
    return step();
  };
  const { carry, writes, status } = write(drive, () => {
    written = true;
  });
  assert.deepEqual([lost, carry, writes, status], [true, false, 2, [73, 0, 0]]);
  holdsTrack(drive, 25, was, 'the second write');
});

// ATN goes low `cycles` cycles into a call of `write_track` for the track, and the cycles the drive takes to serve it
// are returned. It serves ATN within the 500 cycles of any other time, counted from the end of the stretch when the
// interrupts are off for the write, which is over by `end` cycles into the call, and the head reads when it does.
// `write_track` is then called again with the job as it was, and leaves the track whole. A call whose track was whole
// before ATN came returns as callDrive has it, to $0100, with the interrupts off and nothing more to do: it returns
// null.
function dropped(track, cycles, end) {
  const { drive, was } = driveReady();
  const { bus, cpu, ram, via2 } = drive;
  give(drive, track);
  ram.set([0xff, 0x00], 0x00ff + cpu.sp);
  cpu.sp = (cpu.sp - 2) & 0xff;
  cpu.i = false;
  cpu.pc = dosLabel('write_track');
  const start = drive.cycles;
  while (drive.cycles - start < cycles) drive.step();
  bus.c64Atn = true;
  drive.watchBus();
  const low = drive.cycles;
  let [held, from] = [cpu.i, low];
  while ((drive.read(0x1800) & 0x10) === 0) {
    if (cpu.pc === 0x0100) {
      assert.deepEqual([cpu.c, cpu.i], [false, true], `the track is whole, ATN ${cycles} cycles in`);
      return null;
    }
    const waited = drive.cycles - from;
    const most = held ? Math.max(end - cycles, LEAVES) : LEAVES;
    assert.ok(waited < most, `ATN waits ${waited} cycles, ${cycles} cycles into the call`);
    drive.step();
    if (held && !cpu.i) [held, from] = [false, drive.cycles];
  }
  const took = drive.cycles - low;
  assert.deepEqual([via2.cb2, via2.ddra], [true, 0x00], `the head reads when ATN is served, ${cycles} cycles in`);
  bus.c64Atn = false;
  drive.watchBus();
  runTo(drive, 'main_idle');
  const { carry } = callDrive({ drive }, dosLabel('write_track'), {}, WRITES);
  assert.deepEqual([carry, ram[dosLabel('status')]], [false, 73], `the call made again, ATN ${cycles} cycles in`);
  holdsTrack(drive, track, was, `ATN ${cycles} cycles into the call`);
  return took;
}

test('ATN low during a track: it waits while the head writes, and the call made again leaves the track whole', () => {
  for (const track of [1, 31]) {
    const { drive } = driveReady();
    give(drive, track);
    drive.cpu.i = false;
    const { cycles, first, held } = write(drive);
    // Every 49,999th cycle of the whole call, the two ends of the write, and the last cycles of the read-back.
    const moments = [];
    for (let at = 0; at < cycles; at += 49999) moments.push(at);
    moments.push(first - 300, first + 100, first + held - 300, first + held + 20, cycles - 200, cycles - 20);
    const took = moments.map((at) => dropped(track, at, first + held));
    const served = took.filter((cycles) => cycles !== null);
    assert.ok(Math.min(...served) < LEAVES, 'ATN outside the write is served at once');
    assert.ok(Math.max(...served) > stretch(track) - 30000, 'ATN early in the write waits for most of it');
    assert.equal(took.at(-1), null, 'ATN behind the last compare finds the track whole');
    assert.ok(took.filter((cycles) => cycles === null).length < 3, 'ATN drops every call but the last moments');
  }
});
