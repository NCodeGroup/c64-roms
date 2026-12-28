// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the command `N:name,id` (docs/designs/own-roms/dos1541.md, section "Formatting a disk") on the test machine:
// the disks it leaves, its errors, and ATN in it, with the KERNAL and BASIC on the other end of the bus.

import assert from 'node:assert/strict';
import { blankDisk, d64FromDisk, diskFromD64, sectorsOfRing } from './c64sim/gcr.mjs';
import { booted, direct, dosLabel, kernalReady, program, screenRows } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { sectorsOnTrack, writeD64 } from './d64-write.mjs';
import { romTest as test } from './test-needs.mjs';

// The sample disk holds three files under the id SD. Its byte at offset 2 of track 18, sector 0 names another DOS's
// format here, which a format doesn't look at (ADR-1050).
const image = sampleDisk();
image[0x16502] = 0x42;

const LIMIT = 100000000;
const TRACKS = Array.from({ length: 35 }, (_, index) => index + 1);
// A sector's bytes on the disk, and in them the place of a byte of its data block (ADR-1019).
const SECTOR = 363;
const DAMAGED = 129;
// The most cycles ATN waits for the drive while a track is written, by ADR-1019, and at any other time but a sector's
// write.
const TRACK = 213856;
const LEAVES = 500;

// A program that sends a command and prints its status.
const sent = (text) => [
  `10 OPEN 15,8,15:PRINT#15,"${text}"`,
  '20 INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S',
];

// Fails unless the disk decodes to the 683 sectors writeD64 gives a disk without files, each with the id in its header.
function holdsEmpty(disk, name, id, of) {
  assert.deepEqual(d64FromDisk(disk), writeD64({ name, id, files: [] }), `the 683 sectors, ${of}`);
  const ids = disk.flatMap((ring) => sectorsOfRing(ring).map(({ id1, id2 }) => String.fromCharCode(id1, id2)));
  assert.deepEqual([ids.length, [...new Set(ids)]], [683, [id]], `the headers' id, ${of}`);
}

// The tracks the head begins to write from now on, in that order. `after(count, position)` runs each time it reads
// again, with the cell it was switched in.
function writes(drive, after = () => {}) {
  const tracks = [];
  const step = drive.step.bind(drive);
  let writing = false;
  drive.step = () => {
    const taken = step();
    const now = drive.via2.cb2 === false;
    if (now && !writing) tracks.push((drive.halfTrack >> 1) + 1);
    if (!now && writing) after(tracks.length, drive.position);
    writing = now;
    return taken;
  };
  return tracks;
}

for (const [name, ntsc] of [['PAL', false], ['NTSC', true]]) {
  const make = (disk) => {
    const c64 = booted({ ntsc, drive: true });
    c64.drive.disk = disk;
    return c64;
  };

  test(`${name}: N:name,id formats a blank disk and one that held files under another id`, () => {
    for (const [kind, disk, command, title, id] of [
      ['blank', blankDisk(), 'N:BLANK DISK,01', 'BLANK DISK', '01'],
      ['sample', diskFromD64(image), 'NEW0: SIXTEEN  LETTERS ,:12', 'SIXTEEN  LETTERS', ':1'],
    ]) {
      const c64 = make(disk);
      const tracks = writes(c64.drive);
      assert.deepEqual(program(c64, sent(command), LIMIT), [' 0 OK 0  0  64'], kind);
      assert.deepEqual(tracks, [...TRACKS, 18, 18], `each track once, then the directory and the BAM, ${kind}`);
      holdsEmpty(c64.drive.disk, title, id, kind);
      assert.deepEqual(direct(c64, 'LOAD"$",8', LIMIT), ['SEARCHING FOR $', 'LOADING'], kind);
      const listed = [`0 "${title.padEnd(16)}" ${id} 2A`, '664 BLOCKS FREE.'];
      // Reversed characters, as the title's, have bit 7 set, which screenRows shows as dots.
      const { ram } = c64.c64;
      direct(c64, 'LIST');
      const row = screenRows(c64).findIndex((text) => text.startsWith('0 '));
      const codes = Array.from(ram.subarray(0x0400 + row * 40, 0x0400 + row * 40 + 40), (code) => code & 0x7f);
      const text = String.fromCharCode(...codes.map((code) => (code < 32 ? code + 64 : code))).trimEnd();
      assert.deepEqual([text, screenRows(c64)[row + 1]], listed, kind);
    }
  });

  test(`${name}: N:name,id on a protected disk gives error 26 on no sector, and nothing is written`, () => {
    for (const disk of [blankDisk(), diskFromD64(image)]) {
      const c64 = make(disk);
      const { drive } = c64;
      drive.writeProtected = true;
      const before = structuredClone(disk);
      const tracks = writes(drive);
      const { halfTrack } = drive;
      assert.deepEqual(program(c64, sent('N:NEW DISK,01'), LIMIT), [' 26 WRITE PROTECT ON 0  0  64']);
      assert.deepEqual([tracks, drive.halfTrack], [[], halfTrack], 'the head neither writes nor steps');
      assert.deepEqual(drive.disk, before);
    }
  });

  // The errors have the numbers the Commodore 1541 Disk Drive User's Guide gives them in Appendix B, pages 53 and 56:
  // https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore
  test(`${name}: a track's error ends N:name,id with its track and sector, and the tracks behind it stay`, () => {
    for (const [status, order, fail] of [
      // Track 1 holds no sync mark once it is written.
      [' 74 DRIVE NOT READY 1  0  64', [1], (disk) => () => disk[0].fill(0x55)],
      // A byte of track 2, sector 20 differs behind each of the track's writes, the last sector's end being where the
      // head was switched back.
      [' 25 WRITE ERROR 2  20  64', [1, 2, 2, 2, 2, 2], (disk) => (count, position) => {
        if (count > 1) disk[1][(position + 1 - SECTOR + DAMAGED) % disk[1].length] ^= 0x01;
      }],
    ]) {
      const c64 = make(diskFromD64(image));
      const { disk } = c64.drive;
      const before = structuredClone(disk);
      const tracks = writes(c64.drive, fail(disk));
      assert.deepEqual(program(c64, sent('N:NEW DISK,01'), LIMIT), [status]);
      assert.deepEqual(tracks, order, status);
      assert.deepEqual(disk.slice(order.at(-1)), before.slice(order.at(-1)), status);
    }
  });

  // The KERNAL's TALK for a device that isn't there pulls ATN once in the command, `at` cycles behind the beginning of
  // the head's write number `write`: while the disk comes up to speed, while track 2 is written, while it is read back,
  // and behind track 35, while the directory's sector is read back.
  test(`${name}: N:name,id that ATN interrupts once leaves the disk of one left alone`, () => {
    for (const [write, at, again, most] of [
      [0, 100000, [...TRACKS, 18, 18], LEAVES],
      [2, 20000, [...TRACKS, 18, 18], TRACK + LEAVES],
      [2, 300000, [...TRACKS, 18, 18], LEAVES],
      [36, 20000, [18, 18], LEAVES],
    ]) {
      const of = `ATN ${at} cycles behind the beginning of write ${write}`;
      const c64 = kernalReady({ ntsc, drive: true });
      const { drive } = c64;
      const { bus } = c64.c64;
      drive.disk = diskFromD64(image);
      const tracks = writes(drive);
      let [low, waited] = [null, 0];
      const step = drive.step;
      drive.step = () => {
        const taken = step();
        if (!bus.c64Atn || drive.atna) low = null;
        else waited = Math.max(waited, drive.cycles - (low ??= drive.cycles));
        return taken;
      };
      const until = (done) => {
        const start = c64.c64.cycles;
        while (!done()) {
          assert.ok(c64.c64.cycles - start < LIMIT, of);
          c64.idle(100);
        }
      };
      c64.call(0xffb1, { a: 8 });
      c64.call(0xff93, { a: 0x6f });
      for (const letter of 'N:NEW DISK,01') c64.call(0xffa8, { a: letter.charCodeAt(0) });
      c64.call(0xffae);
      until(() => tracks.length >= write);
      c64.idle(at);
      waited = 0;
      assert.equal(tracks.length, write, of);
      c64.call(0xffb4, { a: 9 });
      c64.call(0xffab);
      assert.ok(waited < most && (most === LEAVES || waited > TRACK / 2), `ATN waits ${waited} cycles, ${of}`);
      until(() => drive.ram[dosLabel('pending')] === 0);
      assert.equal(drive.ram[dosLabel('status')], 0, of);
      assert.deepEqual(tracks.slice(write), again, `the tracks written behind ATN, ${of}`);
      holdsEmpty(drive.disk, 'NEW DISK', '01', of);
    }
  });
}
