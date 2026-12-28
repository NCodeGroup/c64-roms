// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what the drive encodes for a sector's write (docs/designs/own-roms/dos1541.md, section "Encoding a sector") on
// the test machine's drive alone: `encode_block` and `encode_header` are called in its CPU, and `encodeGcr` of the test
// machine gives what they are to make.

import assert from 'node:assert/strict';
import { assertCounted } from './annex-figures.mjs';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { encodeGcr } from './c64sim/gcr.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { callDrive, dosLabel } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const RAW = 0x0300;
const BLOCK = 325;
const CHANNEL = 0x0600;
const HEADER = 10;
const SIZE = 256;
// The cycles within which the drive serves ATN, and those one encoding gets, with room.
const LEAVES = 500;
const ENCODES = 100000;

// Three sectors: every byte value once, zeros, and one whose bytes' exclusive-or isn't 0, unlike the other two.
const SECTORS = [
  Uint8Array.from({ length: SIZE }, (_, index) => index),
  new Uint8Array(SIZE),
  Uint8Array.from({ length: SIZE }, (_, index) => (index < 200 ? (index * 7 + 3) & 0xff : 0xa5)),
];

// A drive that has run to its main loop, with no disk.
function driveReady() {
  const drive = new Drive1541({ rom: loadRoms('c64-roms').drive });
  drive.reset();
  runTo(drive, 'main');
  return drive;
}

function runTo(drive, name) {
  const at = dosLabel(name);
  const end = drive.cycles + ENCODES;
  while (drive.cpu.pc !== at) {
    assert.ok(drive.cycles < end, `the drive comes to ${name}`);
    drive.step();
  }
}

const call = (drive, name) => callDrive({ drive }, dosLabel(name), {}, ENCODES);

// Puts a sector's bytes at `buffer` and makes them the job of the next encoding, of which nothing is done.
function give(drive, buffer, data) {
  const { ram } = drive;
  ram.set(data, buffer);
  ram[dosLabel('job_buffer')] = buffer & 0xff;
  ram[dosLabel('job_buffer') + 1] = buffer >> 8;
  ram[dosLabel('encode_left')] = dosLabel('ENCODE_ALL');
}

// The 325 bytes a sector's data block has on the disk: $07, the 256 bytes, their exclusive-or and $00 $00.
function blockOf(data) {
  const block = new Uint8Array(SIZE + 4);
  block[0] = 0x07;
  block.set(data, 1);
  block[SIZE + 1] = data.reduce((sum, byte) => sum ^ byte, 0);
  return encodeGcr(block);
}

test("a sector is encoded from a channel's buffer, which keeps its bytes, and in place in the raw buffer", () => {
  const drive = driveReady();
  const { ram } = drive;
  for (const data of SECTORS) {
    for (const buffer of [CHANNEL, RAW]) {
      ram.fill(0xaa, RAW, 0x0500);
      give(drive, buffer, data);
      call(drive, 'encode_block');
      const from = `from $${buffer.toString(16)}`;
      assert.deepEqual(ram.slice(RAW, RAW + BLOCK), blockOf(data), from);
      assert.ok(ram.subarray(RAW + BLOCK, 0x0500).every((byte) => byte === 0xaa), `nothing behind the block, ${from}`);
      if (buffer === CHANNEL) assert.deepEqual(ram.slice(CHANNEL, CHANNEL + SIZE), data, 'the buffer keeps its bytes');
    }
  }
});

test('ATN low at any time of an encoding: the drive serves ATN, and the encoding goes on at the group it left', () => {
  const [data] = SECTORS;
  const left = dosLabel('encode_left');
  const end = dosLabel('encode_done');
  let dropped = 0;
  for (let cycles = 0, whole = false; !whole; cycles += 13) {
    const drive = driveReady();
    const { bus, cpu, ram } = drive;
    give(drive, RAW, data);
    cpu.i = false;
    cpu.pc = dosLabel('encode_block');
    const start = drive.cycles;
    while (drive.cycles - start < cycles && cpu.pc !== end) drive.step();
    whole = cpu.pc === end;
    bus.c64Atn = true;
    drive.watchBus();
    const low = drive.cycles;
    while ((drive.read(0x1800) & 0x10) === 0) {
      assert.ok(drive.cycles - low < LEAVES, `the drive serves ATN, ${cycles} cycles into the encoding`);
      drive.step();
    }
    bus.c64Atn = false;
    drive.watchBus();
    runTo(drive, 'main_idle');
    // The working variables of the encoding, which other work uses meanwhile.
    for (const name of ['count', 'seek_tmp', 'dst', 'raw', 'codes']) ram[dosLabel(name)] = 0x5a;
    if (ram[left] > 0 && ram[left] < 65) dropped += 1;
    call(drive, 'encode_block');
    assert.equal(ram[left], 0, 'no group is left');
    assert.deepEqual(ram.slice(RAW, RAW + BLOCK), blockOf(data), `ATN ${cycles} cycles into the encoding`);
  }
  assert.ok(dropped > 64, `${dropped} encodings went on at a group`);
});

// The cycles from ATN going low now to the drive's write that sets ATNA. The drive is then put back as it was.
function toServe(drive) {
  const { bus, cpu, via1, via2 } = drive;
  const kept = [drive, cpu, via1, via2, bus].map((part) => [part, { ...part }]);
  const ram = drive.ram.slice();
  const low = drive.cycles;
  bus.c64Atn = true;
  drive.watchBus();
  while ((drive.read(0x1800) & 0x10) === 0) {
    assert.ok(drive.cycles - low < LEAVES, `the drive serves ATN within ${LEAVES} cycles`);
    drive.step();
  }
  const took = drive.cycles - low;
  for (const [part, state] of kept) Object.assign(part, state);
  drive.ram.set(ram);
  return took;
}

// The figures dos1541.md gives for an encoding in place, held to the annex by assertCounted, with ATN pulled before
// each instruction of the encoding. The cycles depend on a sector's bytes only where gcr_code crosses a page: a nybble
// whose code lies behind the boundary then takes a cycle more to look up, so zeros and $FF are both counted. The
// block's last group, which also takes the checksum, is the longest, and the third sector gives it $FF for the
// sector's last byte and for the checksum.
test('counted cycles: an encoding in place, and ATN while it runs', () => {
  const zeros = new Uint8Array(SIZE);
  const counts = [zeros, zeros.map(() => 0xff), zeros.with(SIZE - 1, 0xff)].map((data) => {
    const ready = () => {
      const drive = driveReady();
      give(drive, RAW, data);
      drive.cpu.i = false;
      return drive;
    };
    const { cycles } = call(ready(), 'encode_block');

    const drive = ready();
    const { cpu } = drive;
    const end = dosLabel('encode_done');
    cpu.pc = dosLabel('encode_block');
    let held = 0;
    let most = 0;
    for (let sei = 0; cpu.pc !== end;) {
      most = Math.max(most, toServe(drive));
      const before = drive.cycles;
      const off = cpu.i;
      drive.step();
      if (!off && cpu.i) sei = before;
      if (off && !cpu.i) held = Math.max(held, drive.cycles - sei);
    }
    return { cycles, held, most };
  });
  const held = Math.max(...counts.map((count) => count.held));
  const most = Math.max(...counts.map((count) => count.most));
  assertCounted(
    ['dos1541.md', 'takes # cycles for a sector of zeros and # for one of `$FF`', [counts[0].cycles, counts[1].cycles]],
    ['dos1541.md', "A group has the CPU's interrupts off for # cycles at most", [held]],
    ['dos1541.md', 'serves ATN within # cycles at any cycle of an encoding, # at most', [LEAVES, most]],
  );
});

test('the header a write looks for is encoded with the job and the id of the disk', () => {
  const drive = driveReady();
  const { ram } = drive;
  for (const [track, sector, id2, id1] of [[1, 0, 0x44, 0x53], [18, 1, 0x41, 0x32], [35, 16, 0x00, 0xff]]) {
    ram.fill(0xaa, RAW, 0x0500);
    ram[dosLabel('job_track')] = track;
    ram[dosLabel('job_sector')] = sector;
    ram[dosLabel('disk_id')] = id2;
    ram[dosLabel('disk_id') + 1] = id1;
    call(drive, 'encode_header');
    const at = dosLabel('want_hdr');
    const header = Uint8Array.of(0x08, sector ^ track ^ id2 ^ id1, sector, track, id2, id1, 0x0f, 0x0f);
    assert.deepEqual(ram.slice(at, at + HEADER), encodeGcr(header), `track ${track} sector ${sector}`);
    assert.ok(ram.subarray(RAW, at).every((byte) => byte === 0xaa), 'the raw buffer is left alone');
    assert.ok(ram.subarray(at + HEADER, 0x0500).every((byte) => byte === 0xaa), 'so is what lies behind the header');
  }
});

test('the BAM and the header a write looks for have the places in RAM that ADR-1034 gives them', () => {
  assert.equal(dosLabel('bam'), 0x0260);
  assert.equal(dosLabel('want_hdr'), 0x0445);
});
