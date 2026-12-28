// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's sector reader (docs/designs/own-roms/dos1541.md, sections "The Disk" and "Reading a sector") on
// the test machine: `read_sector` is called in the drive's own CPU, on a disk made from the sample disk.

import assert from 'node:assert/strict';
import { sectorsOnTrack, writeD64 } from './d64-write.mjs';
import { decodeGcr, diskFromD64, encodeGcr } from './c64sim/gcr.mjs';
import { callDrive, dosLabel, machine } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { romTest as test } from './test-needs.mjs';

const image = sampleDisk();
const BUFFER = 0x0500;

function sectorOf(track, sector) {
  let offset = 0;
  for (let t = 1; t < track; t += 1) offset += sectorsOnTrack(t);
  return image.subarray((offset + sector) * 256, (offset + sector + 1) * 256);
}

// A machine whose drive has run to its main loop, with the disk's rings given.
function driveReady(options) {
  const c64 = machine({ drive: true, ...options });
  c64.reset();
  const main = dosLabel('main');
  c64.runUntil((m) => m.drive.cpu.pc === main, 3000000);
  return c64;
}

function read(c64, track, sector, limit) {
  const { ram } = c64.drive;
  ram[dosLabel('job_track')] = track;
  ram[dosLabel('job_sector')] = sector;
  ram[dosLabel('job_buffer')] = BUFFER & 0xff;
  ram[dosLabel('job_buffer') + 1] = BUFFER >> 8;
  ram.fill(0, BUFFER, BUFFER + 256);
  return callDrive(c64, dosLabel('read_sector'), {}, limit);
}

// Starts read_sector for a sector as `read` does and steps the drive until `stop(drive)` holds: the read is left
// there, as when ATN drops it, and the next call starts another.
function leave(c64, track, sector, stop) {
  const { drive } = c64;
  const { cpu, ram } = drive;
  ram[dosLabel('job_track')] = track;
  ram[dosLabel('job_sector')] = sector;
  ram[dosLabel('job_buffer')] = BUFFER & 0xff;
  ram[dosLabel('job_buffer') + 1] = BUFFER >> 8;
  cpu.pc = dosLabel('read_sector');
  const start = drive.cycles;
  while (!stop(drive)) {
    assert.ok(drive.cycles - start < 3000000, 'the read reaches the place it is left at');
    drive.step();
  }
}

test('read_sector reads sectors of the tracks 1, 17, 18, 19 and 35', () => {
  const c64 = driveReady({ disk: image });
  const cases = [[18, 0], [18, 1], [1, 0], [17, 20], [19, 0], [35, 16]];
  for (const [track, sector] of cases) {
    const { carry } = read(c64, track, sector);
    assert.equal(carry, false, `track ${track} sector ${sector}`);
    assert.deepEqual(c64.drive.ram.subarray(BUFFER, BUFFER + 256), sectorOf(track, sector),
      `track ${track} sector ${sector}`);
  }
});

test('read_sector steps the head to the track', () => {
  const c64 = driveReady({ disk: image });
  assert.equal(read(c64, 18, 0).carry, false);
  assert.equal(c64.drive.halfTrack, 34);
  assert.equal(read(c64, 1, 0).carry, false);
  assert.equal(c64.drive.halfTrack, 0);
  assert.equal(read(c64, 35, 16).carry, false);
  assert.equal(c64.drive.halfTrack, 68);
});

// A ring of `diskFromD64` holds each sector as a sync mark, a header block, a gap, a sync mark, a data block and a gap.
const SYNC = 5;
const BLOCK = 325;
const BLOCK_START = SYNC + 10 + 9 + SYNC;
const SECTOR = BLOCK_START + BLOCK + 9;
// From a sector's header block to its data block.
const TO_HEADER = BLOCK_START - SYNC;

// The 10 bytes on the disk of a header of the sample disk, whose id is SD, with `fault` exclusive-ored into its
// checksum.
function headerOf(track, sector, fault = 0) {
  return encodeGcr([0x08, sector ^ track ^ 0x44 ^ 0x53 ^ fault, sector, track, 0x44, 0x53, 0x0f, 0x0f]);
}

// The status after a read of track 18 sector 1 that fails: `damage(ring, at)` changes the track's ring first, where
// the sector's data block begins at `at`.
function errorOf(damage) {
  const rings = diskFromD64(image);
  damage(rings[17], SECTOR + BLOCK_START);
  const c64 = driveReady({});
  c64.drive.disk = rings;
  assert.equal(read(c64, 18, 1).carry, true, 'the read fails');
  return c64.drive.ram[dosLabel('status')];
}

// Changes byte `index` of the data block at `at`, 0 its mark and 1 its first data byte, and encodes the block again.
function changeByte(ring, at, index) {
  const decoded = decodeGcr(ring.subarray(at, at + BLOCK));
  decoded[index] ^= 0x01;
  ring.set(encodeGcr(decoded), at);
}

// The errors 20 to 24 and 27 are those the Commodore 1541 Disk Drive User's Guide gives in Appendix B, page 53:
// https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore
test('read_sector answers error 23 for a data block that fails its checksum', () => {
  assert.equal(errorOf((ring, at) => changeByte(ring, at, 10)), 23);
});

test('read_sector answers error 24 for a data block with a code outside the group code', () => {
  // In the first group, which holds the block's mark, behind it, in the middle and in the last filler byte. The bits
  // of $11 reach into a code the table lacks at each of these places.
  for (const offset of [0, 4, 5, 162, BLOCK - 1]) {
    const status = errorOf((ring, at) => {
      ring[at + offset] = 0x11;
    });
    assert.equal(status, 24, `a code of byte ${offset} of the block`);
  }
});

test('read_sector answers error 22 for a sector whose data block is missing', () => {
  // Gap bytes stand for the block and its sync mark, so the next sync mark is the next sector's header's.
  const status = errorOf((ring, at) => ring.fill(0x55, at - SYNC, at + BLOCK));
  assert.equal(status, 22, 'the next header is no data block');
});

test("read_sector answers error 22 for a block whose first byte isn't a data block's", () => {
  assert.equal(errorOf((ring, at) => changeByte(ring, at, 0)), 22);
});

test('read_sector answers error 27 for a sector whose one header is bad', () => {
  const faults = [
    ['a wrong checksum', (ring, at) => ring.set(headerOf(18, 1, 0x01), at)],
    ['a code outside the group code', (ring, at) => ring.fill(0x00, at + 9, at + 10)],
    ['the track 36', (ring, at) => ring.set(headerOf(36, 1), at)],
  ];
  for (const [name, damage] of faults) {
    assert.equal(errorOf((ring, at) => damage(ring, at - TO_HEADER)), 27, `error 27 for a header with ${name}`);
  }
});

test('read_sector answers error 20 for a sector whose header has gone', () => {
  // Gap bytes stand for the header and its sync mark.
  const status = errorOf((ring, at) => ring.fill(0x55, at - TO_HEADER - SYNC, at - TO_HEADER + 10));
  assert.equal(status, 20);
});

test('a read whose header names another track ends in error 20 after five tries', () => {
  // The header says 17, so each step to track 18 leads the head off it again.
  assert.equal(errorOf((ring, at) => ring.set(headerOf(17, 1), at - TO_HEADER)), 20);
});

test("a bad header of another track leaves a read's error for a missing header at 20", () => {
  const c64 = driveReady({ disk: image });
  const { drive } = c64;
  const { ram } = drive;
  assert.equal(read(c64, 10, 0).carry, false);
  // The head stands on track 10 and the drive counts 11. On 10 the header of sector 1 is bad once and then right, so
  // the head steps to 11, where the header of sector 1 has gone.
  ram[dosLabel('head_track')] = 11;
  const at = SECTOR + SYNC;
  drive.disk[9].set(headerOf(10, 1, 0x01), at);
  drive.disk[10].fill(0x55, SECTOR, at + 10);
  const bad = dosLabel('bad_headers');
  const step = drive.step.bind(drive);
  drive.step = () => {
    if (ram[bad] === 1) drive.disk[9].set(headerOf(10, 1), at);
    return step();
  };
  assert.equal(read(c64, 11, 1).carry, true);
  assert.deepEqual([ram[dosLabel('status')], drive.halfTrack], [20, 20], 'the error is 20, on track 11');
});

test('read_sector answers error 21 when no sync mark comes behind one it has seen', () => {
  const c64 = driveReady({ disk: image });
  const { drive } = c64;
  const seen = dosLabel('seen_sync');
  const step = drive.step.bind(drive);
  // Once the read has seen a mark, gap bytes stand for the whole track.
  drive.step = () => {
    if (drive.ram[seen] !== 0 && drive.disk[17][0] !== 0x55) drive.disk[17].fill(0x55);
    return step();
  };
  assert.equal(read(c64, 18, 0).carry, true);
  assert.equal(drive.ram[dosLabel('status')], 21);
});

test('read_sector answers error 74 when the drive has no disk', () => {
  const c64 = driveReady({});
  const { carry, cycles } = read(c64, 18, 0, 3000000);
  assert.equal(carry, true);
  assert.equal(c64.drive.ram[dosLabel('status')], 74);
  assert.ok(cycles < 3000000);
});

test('read_sector answers error 20 for a sector the track does not have', () => {
  const c64 = driveReady({ disk: image });
  const { carry } = read(c64, 18, 19);
  assert.equal(carry, true);
  assert.equal(c64.drive.ram[dosLabel('status')], 20);
});

test("the homing ends on track 1 with phase 0, after a reset and from each phase a read is left with", () => {
  // The read of `track` is taken to the end of its homing, which must leave the head on track 1 with that track's
  // phase, and is then made.
  const homed = (c64, track, when) => {
    const { drive } = c64;
    leave(c64, track, 0, () => drive.cpu.pc === dosLabel('read_seek'));
    assert.equal(drive.read(0x1c00) & 3, 0, `${when}: the homing ends with phase 0`);
    assert.equal(drive.halfTrack, 0, `${when}: the homing ends on track 1`);
    assert.equal(read(c64, track, 0).carry, false, `${when}: the next read`);
    assert.equal(drive.halfTrack, 2 * (track - 1), `${when}: the head stands on the track`);
    assert.deepEqual(drive.ram.subarray(BUFFER, BUFFER + 256), sectorOf(track, 0), when);
  };
  homed(driveReady({ disk: image }), 18, 'after a reset');
  // A read is left behind a track's first half step, inwards and outwards, and behind its second one before the ROM
  // has the track again, on an odd track and on an even one: the stepper's phase is then 3, 1, 0 and 2.
  for (const [track, halfTrack, phase] of [[19, 35, 3], [17, 33, 1], [19, 36, 0], [20, 38, 2]]) {
    const c64 = driveReady({ disk: image });
    const { drive } = c64;
    assert.equal(read(c64, 18, 0).carry, false);
    leave(c64, track, 0, () => drive.halfTrack === halfTrack);
    assert.equal(drive.ram[dosLabel('head_track')], 0, `phase ${phase}: the head's track is unknown`);
    assert.equal(drive.read(0x1c00) & 3, phase);
    homed(c64, track, `a read left with phase ${phase}`);
  }
});

test('a read left while the disk comes up to speed: the next read waits the 300 ms again', () => {
  const c64 = driveReady({ disk: image });
  const { drive } = c64;
  assert.equal(read(c64, 18, 0).carry, false);
  drive.write(0x1c00, drive.read(0x1c00) & 0xfb);
  leave(c64, 18, 0, () => drive.motor);
  const waited = read(c64, 18, 0);
  assert.equal(waited.carry, false);
  assert.ok(waited.cycles >= 300000, `${waited.cycles} cycles with the wait`);
  const next = read(c64, 18, 0);
  assert.equal(next.carry, false);
  assert.ok(next.cycles < 300000, `${next.cycles} cycles without it`);
});

test('a read that fails turns the interrupts off before it sets the status, so ATN cannot leave half of it', () => {
  const c64 = driveReady({ disk: image });
  const { cpu, ram } = c64.drive;
  cpu.i = false;
  leave(c64, 18, 19, () => ram[dosLabel('status')] === 20);
  assert.equal(cpu.i, true);
});

// The two bytes of the disk's id that the drive holds, the id's first byte first.
function idOf({ drive: { ram } }) {
  const at = dosLabel('disk_id');
  return String.fromCharCode(ram[at + 1], ram[at]);
}

const diskWithId = (id) => diskFromD64(writeD64({ name: 'TEST', id, files: [] }));

test("a read of track 18 sector 0 keeps the disk's id, and one of another disk that disk's", () => {
  const c64 = driveReady({ disk: image });
  assert.equal(idOf(c64), '\0\0', 'after a reset the drive holds no id');
  assert.equal(read(c64, 18, 0).carry, false);
  assert.equal(idOf(c64), 'SD');
  c64.drive.disk = diskWithId('X7');
  for (const [track, sector] of [[18, 1], [17, 0]]) {
    assert.equal(read(c64, track, sector).carry, false);
    assert.equal(idOf(c64), 'SD', `track ${track} sector ${sector} leaves the id`);
  }
  assert.equal(read(c64, 18, 0).carry, false);
  assert.equal(idOf(c64), 'X7');
  c64.drive.disk = null;
  assert.equal(read(c64, 18, 0).carry, true);
  assert.equal(idOf(c64), 'X7', 'a read that fails leaves the id');
});

test('ATN can leave a read of track 18 sector 0 with the id of one disk, never with a byte of each', () => {
  const c64 = driveReady({});
  c64.drive.disk = diskWithId('AB');
  assert.equal(read(c64, 18, 0).carry, false);
  c64.drive.disk = diskWithId('CD');
  const { cpu } = c64.drive;
  cpu.i = false;
  const seen = new Set();
  leave(c64, 18, 0, () => {
    if (!cpu.i) seen.add(idOf(c64));
    return seen.has('CD');
  });
  assert.deepEqual([...seen], ['AB', 'CD']);
});
