// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's group code, its disk rings and its 6522 VIA (docs/designs/own-roms/simulator.md,
// section "Drive").

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectorsOnTrack } from './d64-write.mjs';
import {
  bitRateOf, blankDisk, byteTime, d64FromDisk, decodeGcr, diskFromD64, encodeGcr, NO_BYTE, sectorsOfRing,
  tryDecodeGcr,
} from './c64sim/gcr.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { Via6522 } from './c64sim/via6522.mjs';

const image = () => sampleDisk();

test('encodeGcr of 08 01 02 03 is worked out from the table', () => {
  // The nybbles 0 8 0 1 0 2 0 3 are 01010 01001 01010 01011 01010 10010 01010 10011 in the table. Packed high bit
  // first, the 40 bits are 01010010 01010100 10110101 01001001 01010011 (the bytes $52 $54 $B5 $49 $53).
  assert.deepEqual([...encodeGcr([8, 1, 2, 3])], [0x52, 0x54, 0xb5, 0x49, 0x53]);
});

test('decodeGcr undoes encodeGcr for 256 bytes and rejects a code the table lacks', () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => (i * 37 + 11) & 0xff);
  assert.deepEqual(decodeGcr(encodeGcr(bytes)), bytes);
  assert.throws(() => decodeGcr(Uint8Array.of(0, 0, 0, 0, 0)));
});

test('tryDecodeGcr gives null for a code the table lacks and throws any other error', () => {
  assert.deepEqual(tryDecodeGcr(encodeGcr([8, 1, 2, 3])), Uint8Array.of(8, 1, 2, 3));
  assert.equal(tryDecodeGcr(Uint8Array.of(0, 0, 0, 0, 0)), null);
  assert.throws(() => tryDecodeGcr(new Uint8Array(4)), /multiple of 5 bytes, not 4/);
});

test('every sector of the sample disk is in its track\'s ring as a header block and a data block', () => {
  const bytes = image();
  const disk = diskFromD64(bytes);
  assert.equal(disk.length, 35);
  const directory = sectorsOnTrack(1) * 17 * 256;
  const id1 = bytes[directory + 0xa2];
  const id2 = bytes[directory + 0xa3];
  let first = 0;
  for (let track = 1; track <= 35; track += 1) {
    const ring = disk[track - 1];
    const count = sectorsOnTrack(track);
    assert.equal(ring.length, count * 363);
    for (let sector = 0; sector < count; sector += 1) {
      let at = sector * 363;
      for (let i = 0; i < 5; i += 1) assert.equal(ring[at + i], 0xff);
      at += 5;
      const header = decodeGcr(ring.subarray(at, at + 10));
      assert.deepEqual([...header], [0x08, sector ^ track ^ id2 ^ id1, sector, track, id2, id1, 0x0f, 0x0f]);
      at += 10 + 9;
      for (let i = 0; i < 5; i += 1) assert.equal(ring[at + i], 0xff);
      at += 5;
      const block = decodeGcr(ring.subarray(at, at + 325));
      const data = bytes.subarray((first + sector) * 256, (first + sector + 1) * 256);
      assert.equal(block[0], 0x07);
      assert.deepEqual(block.subarray(1, 257), data);
      assert.equal(block[257], data.reduce((sum, byte) => sum ^ byte, 0));
    }
    first += count;
  }
  assert.equal(disk[0].length / 363, 21);
  assert.equal(disk[34].length / 363, 17);
});

test('a track has the bit rate and the byte time of its zone, past track 35 those of the last', () => {
  const tracks = [1, 17, 18, 24, 25, 30, 31, 35, 36, 42];
  assert.deepEqual(tracks.map(bitRateOf), [3, 3, 2, 2, 1, 1, 0, 0, 0, 0]);
  assert.deepEqual(tracks.map(byteTime), [26, 26, 28, 28, 30, 30, 32, 32, 32, 32]);
});

test('a blank disk is 35 tracks that hold no byte, as long as a turn of 200,000 cycles', () => {
  const disk = blankDisk();
  assert.equal(disk.length, 35);
  assert.deepEqual([1, 17, 18, 24, 25, 30, 31, 35].map((track) => disk[track - 1].length),
    [7692, 7692, 7142, 7142, 6666, 6666, 6250, 6250]);
  assert.equal(NO_BYTE, 0x00);
  for (const ring of disk) {
    assert.ok(ring.every((byte) => byte === NO_BYTE));
    assert.deepEqual(sectorsOfRing(ring), []);
  }
});

test('a blank disk shares no ring with another, so what the drive writes on one stays off the rest', () => {
  const written = blankDisk();
  const before = blankDisk();
  for (const ring of written) ring.fill(0x55);
  for (const disk of [before, blankDisk()]) {
    assert.ok(disk.every((ring) => ring.every((byte) => byte === NO_BYTE)));
  }
});

test('sectorsOfRing finds each sector wherever the ring starts, and says what is wrong with one', () => {
  const bytes = image();
  const ring = diskFromD64(bytes)[17];
  const id1 = bytes[0x165a2];
  const id2 = bytes[0x165a3];
  const data = (sector) => bytes.subarray(0x16500 + sector * 256, 0x16600 + sector * 256);
  const good = (sector) => ({ track: 18, sector, id1, id2, data: data(sector), error: null });
  const order = (first) => Array.from({ length: 19 }, (_, index) => (first + index) % 19);
  assert.deepEqual(sectorsOfRing(ring), order(0).map(good));
  // The ring turned so that it starts inside sector 2's data block, inside its header and inside its sync mark.
  for (const [start, first] of [[2 * 363 + 100, 3], [2 * 363 + 8, 3], [2 * 363 + 3, 2]]) {
    const turned = Uint8Array.of(...ring.subarray(start), ...ring.subarray(0, start));
    assert.deepEqual(sectorsOfRing(turned), order(first).map(good), `from byte ${start}`);
  }
  const bad = (change) => {
    const copy = ring.slice();
    change(copy);
    return sectorsOfRing(copy).map(({ sector, error }) => [sector, error]).filter(([, error]) => error !== null);
  };
  // Sector 1's header: its sector byte changes and its checksum stays.
  assert.deepEqual(bad((copy) => copy.set(encodeGcr([8, 1 ^ 18 ^ id2 ^ id1, 2, 18, id2, id1, 15, 15]), 363 + 5)),
    [[2, 'header checksum']]);
  // Sector 1's data block: one data byte changes; its sync mark goes; it holds a cell with no byte.
  const block = 363 + 5 + 10 + 9 + 5;
  assert.deepEqual(bad((copy) => {
    const decoded = decodeGcr(copy.subarray(block, block + 325));
    decoded[10] ^= 0x01;
    copy.set(encodeGcr(decoded), block);
  }), [[1, 'data checksum']]);
  assert.deepEqual(bad((copy) => copy.fill(0x55, block - 5, block)), [[1, 'no data block']]);
  assert.deepEqual(bad((copy) => { copy[block + 200] = NO_BYTE; }), [[1, 'no data block']]);
  assert.deepEqual(sectorsOfRing(new Uint8Array(40).fill(0xff)), []);
});

test('d64FromDisk gives back the image a disk was made from, and names the sectors that do not decode', () => {
  const bytes = image();
  const disk = diskFromD64(bytes);
  assert.deepEqual(d64FromDisk(disk), bytes);
  disk[17][363 + 5 + 10 + 9 + 5 + 200] = NO_BYTE;
  disk[34].copyWithin(0, 363, 2 * 363);
  assert.throws(() => d64FromDisk(disk),
    { message: "3 of 683 sectors don't decode: 18/1 (no data block), 35/0 (found 0 times), 35/1 (found 2 times)" });
  assert.throws(() => d64FromDisk(blankDisk()), /^Error: 683 of 683 sectors don't decode: 1\/0 \(found 0 times\), /);
});

test('timer 1 in one-shot mode flags once and in free-running mode again and again', () => {
  const via = new Via6522();
  via.write(11, 0x00);
  via.write(4, 9);
  via.write(5, 0);
  assert.equal(via.read(13) & 0x40, 0);
  via.tick(5);
  assert.equal(via.read(13) & 0x40, 0);
  via.tick(10);
  assert.equal(via.read(13) & 0x40, 0x40);
  via.write(13, 0x40);
  via.tick(1000);
  assert.equal(via.read(13) & 0x40, 0);

  via.write(11, 0x40);
  via.write(4, 9);
  via.write(5, 0);
  for (let round = 0; round < 3; round += 1) {
    via.tick(11);
    assert.equal(via.read(13) & 0x40, 0x40);
    via.write(13, 0x40);
    assert.equal(via.read(13) & 0x40, 0);
  }
});

test('reading the timer\'s low counter clears its flag', () => {
  const via = new Via6522();
  via.write(4, 3);
  via.write(5, 0);
  via.tick(10);
  assert.equal(via.read(13) & 0x40, 0x40);
  via.read(4);
  assert.equal(via.read(13) & 0x40, 0);
});

test('the enable mask sets and clears through bit 7 and irq follows', () => {
  const via = new Via6522();
  via.write(4, 1);
  via.write(5, 0);
  via.tick(10);
  assert.equal(via.irq, false);
  via.write(14, 0xc0);
  assert.equal(via.read(14), 0xc0);
  assert.equal(via.irq, true);
  assert.equal(via.read(13) & 0x80, 0x80);
  via.write(14, 0x40);
  assert.equal(via.read(14), 0x80);
  assert.equal(via.irq, false);
});

test('port directions mask what is written and what is read', () => {
  const written = [];
  const via = new Via6522({ readB: () => 0xaa, readA: () => 0x55, writeB: (v) => written.push(v) });
  via.write(2, 0x0f);
  via.write(0, 0xff);
  assert.equal(written.at(-1), 0x0f);
  assert.equal(via.read(0), 0x0f | (0xaa & 0xf0));
  via.write(3, 0xf0);
  via.write(1, 0x3c);
  assert.equal(via.read(1), 0x30 | (0x55 & 0x0f));
  assert.equal(via.read(2), 0x0f);
  assert.equal(via.read(3), 0xf0);
});

test('ca1 sets flag bit 1 and reading port A clears it', () => {
  const via = new Via6522();
  via.ca1();
  assert.equal(via.read(13) & 0x02, 0x02);
  via.write(14, 0x82);
  assert.equal(via.irq, true);
  via.read(1);
  assert.equal(via.read(13) & 0x02, 0);
  assert.equal(via.irq, false);
});

test('ca2 and cb2 are high or low only while the PCR holds them so', () => {
  const via = new Via6522();
  assert.deepEqual([via.ca2, via.cb2], [null, null]);
  via.write(12, 0xee);
  assert.deepEqual([via.ca2, via.cb2], [true, true]);
  via.write(12, 0xce);
  assert.deepEqual([via.ca2, via.cb2], [true, false]);
  via.write(12, 0xec);
  assert.deepEqual([via.ca2, via.cb2], [false, true]);
  for (const mode of [0, 1, 2, 3, 4, 5]) {
    via.write(12, (mode << 5) | (mode << 1) | 0x11);
    assert.deepEqual([via.ca2, via.cb2], [null, null], `mode ${mode}`);
  }
  via.write(12, 0xce);
  via.reset();
  assert.deepEqual([via.ca2, via.cb2], [null, null]);
});
