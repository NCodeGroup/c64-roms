// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's sector reader (docs/designs/own-roms/dos1541.md, sections "The Disk" and "Reading a sector") on
// the test machine: `read_sector` is called in the drive's own CPU, on a disk made from the sample disk.

import assert from 'node:assert/strict';
import { sectorsOnTrack } from './d64-write.mjs';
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

test('read_sector answers error 23 for a data block that fails its checksum', () => {
  const rings = diskFromD64(image);
  // The ring's track 18 sector 1: header, then data block; one data byte changes before it is encoded again.
  const ring = rings[17];
  const sectorLength = 5 + 10 + 9 + 5 + 325 + 9;
  const block = 5 + 10 + 9 + 5;
  const at = sectorLength + block;
  const decoded = decodeGcr(ring.subarray(at, at + 325));
  decoded[10] ^= 0x01;
  ring.set(encodeGcr(decoded), at);
  const c64 = driveReady({});
  c64.drive.disk = rings;
  const { carry } = read(c64, 18, 1);
  assert.equal(carry, true);
  assert.equal(c64.drive.ram[dosLabel('status')], 23);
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

test('a read left between the two half steps of a track: the next read homes the head and reads the sector', () => {
  const c64 = driveReady({ disk: image });
  assert.equal(read(c64, 18, 0).carry, false);
  leave(c64, 19, 0, (drive) => drive.halfTrack === 35);
  assert.equal(read(c64, 19, 0).carry, false);
  assert.equal(c64.drive.halfTrack, 36);
  assert.deepEqual(c64.drive.ram.subarray(BUFFER, BUFFER + 256), sectorOf(19, 0));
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
