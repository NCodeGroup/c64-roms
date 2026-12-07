// Copyright © NCode Group
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkD64, IMAGE_SIZE, readD64, sectorsOnTrack, writeD64 } from './d64-write.mjs';

const program = (length, seed) => Uint8Array.from({ length }, (_, i) => (i < 2 ? [0x01, 0x08][i] : (i * seed) & 0xff));

test('an empty disk is 683 sectors with 664 blocks free', () => {
  const image = writeD64({ name: 'empty', id: 'xy', files: [] });
  assert.equal(image.length, 174848);
  assert.equal(IMAGE_SIZE, 174848);
  const disk = readD64(image);
  assert.equal(disk.name, 'EMPTY');
  assert.equal(disk.id, 'XY');
  assert.equal(disk.freeBlocks, 664);
  assert.deepEqual(disk.files, []);
});

test('files read back with their names, sizes and bytes, in order', () => {
  const small = program(100, 7);
  const large = program(1000, 13);
  const exact = program(254, 3);
  const disk = readD64(writeD64({
    name: 'c64 tank wars', id: 'tw', files: [
      { name: 'tank wars', data: small },
      { name: 'tank wars basic', data: large },
      { name: 'exact', data: exact },
    ],
  }));
  assert.deepEqual(disk.files.map((f) => [f.name, f.type, f.blocks]), [
    ['TANK WARS', 0x82, 1],
    ['TANK WARS BASIC', 0x82, 4],
    ['EXACT', 0x82, 1],
  ]);
  assert.deepEqual(disk.files[0].data, small);
  assert.deepEqual(disk.files[1].data, large);
  assert.deepEqual(disk.files[2].data, exact);
  assert.equal(disk.freeBlocks, 664 - 6);
});

test('the BAM\'s free counts match its bitmaps, and the first file starts on track 17', () => {
  const image = writeD64({ name: 'bam', id: 'bm', files: [{ name: 'a', data: program(3000, 5) }] });
  const bam = 17 * 21 * 256; // track 18, sector 0: after 17 tracks of 21 sectors
  for (let track = 1; track <= 35; track += 1) {
    const entry = bam + 4 * track;
    let bits = 0;
    for (let sector = 0; sector < sectorsOnTrack(track); sector += 1) {
      if (image[entry + 1 + (sector >> 3)] & (1 << (sector & 7))) bits += 1;
    }
    assert.equal(image[entry], bits, `track ${track}`);
  }
  const directory = bam + 256;
  assert.equal(image[directory + 3], 17);
});

test('more than eight files chain a second directory sector', () => {
  const files = Array.from({ length: 10 }, (_, i) => ({ name: `file ${i}`, data: program(10, i + 1) }));
  const disk = readD64(writeD64({ name: 'many', id: 'mn', files }));
  assert.deepEqual(disk.files.map((f) => f.name), files.map((f) => f.name.toUpperCase()));
});

test('a name longer than 16 characters is refused', () => {
  const files = [{ name: 'a'.repeat(17), data: program(4, 1) }];
  assert.throws(() => writeD64({ name: 'x', id: 'x', files }), /longer than 16/);
});

test('a disk too small for its files is refused', () => {
  const files = [{ name: 'big', data: program(665 * 254, 1) }];
  assert.throws(() => writeD64({ name: 'full', id: 'fl', files }), /the disk is full/);
});

test("a name with a character a disk name can't hold is refused", () => {
  const files = [{ name: 'a{b', data: program(4, 1) }];
  assert.throws(() => writeD64({ name: 'x', id: 'x', files }), /"a\{b" has a character a disk name can't hold/);
});

test('a file shorter than its load address is refused', () => {
  const files = [{ name: 'short', data: Uint8Array.of(0x01) }];
  assert.throws(() => writeD64({ name: 'x', id: 'x', files }), /short: a program needs at least its load address/);
});

test('more files than track 18 has directory entries for are refused', () => {
  // Track 18 has 19 sectors: one is the BAM, and each of the other 18 holds 8 entries.
  const files = (count) => Array.from({ length: count }, (_, i) => ({ name: `f${i}`, data: program(2, 1) }));
  assert.equal(readD64(writeD64({ name: 'x', id: 'x', files: files(144) })).files.length, 144);
  assert.throws(() => writeD64({ name: 'x', id: 'x', files: files(145) }), /the directory is full/);
});

test('an image of another size is refused', () => {
  assert.throws(() => readD64(new Uint8Array(174847)), /a 35-track image is 174848 bytes, not 174847/);
});

test('a directory or a file whose chain loops is refused', () => {
  const directory = (17 * 21 + 1) * 256; // track 18, sector 1: after 17 tracks of 21 sectors and the BAM
  const looping = writeD64({ name: 'x', id: 'x', files: [] });
  looping.set([18, 1], directory);
  assert.throws(() => readD64(looping), /the directory loops at 18\/1/);

  const image = writeD64({ name: 'x', id: 'x', files: [{ name: 'a', data: program(10, 1) }] });
  assert.deepEqual([image[directory + 3], image[directory + 4]], [17, 0]);
  image.set([17, 0], 16 * 21 * 256); // track 17, sector 0, made to link to itself
  assert.throws(() => readD64(image), /a file's chain loops at 17\/0/);
});

test('the command line writes an image whose files read back, and shows its usage', () => {
  const script = fileURLToPath(new URL('d64-write.mjs', import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), 'c64-roms-d64-'));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const first = join(folder, 'first.prg');
  const second = join(folder, 'second.prg');
  const out = join(folder, 'out', 'disk.d64');
  writeFileSync(first, program(300, 7));
  writeFileSync(second, program(20, 3));

  const written = run(out, 'sample', 'sd', `first=${first}`, `second=${second}`);
  assert.equal(written.status, 0, written.stderr);
  assert.equal(written.stdout, `${out}: 2 files, 661 blocks free\n`);
  const disk = readD64(new Uint8Array(readFileSync(out)));
  assert.deepEqual([disk.name, disk.id], ['SAMPLE', 'SD']);
  assert.deepEqual(disk.files.map((file) => file.name), ['FIRST', 'SECOND']);
  assert.deepEqual(disk.files[0].data, program(300, 7));
  assert.deepEqual(disk.files[1].data, program(20, 3));

  const usage = run(out, 'sample', 'sd');
  assert.equal(usage.status, 2);
  assert.equal(usage.stderr, 'Usage: node tools/d64-write.mjs <out.d64> <disk name> <id> <NAME=file.prg>...\n');
});

test('checkD64 takes an image that holds its files, and refuses other bytes, another order and a missing file', () => {
  const files = [{ name: 'first', data: program(300, 7) }, { name: 'second', data: program(20, 3) }];
  const image = writeD64({ name: 'sample', id: 'sd', files });
  assert.equal(checkD64(image, files).freeBlocks, 661);
  const refused = /the image doesn't read back as the files it was written from/;
  assert.throws(() => checkD64(image, [files[0], { name: 'second', data: program(20, 4) }]), refused);
  assert.throws(() => checkD64(image, [files[0], { name: 'other', data: files[1].data }]), refused);
  assert.throws(() => checkD64(image, [files[1], files[0]]), refused);
  assert.throws(() => checkD64(image, [files[0]]), refused);
});
