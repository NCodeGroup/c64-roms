// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the sample disk (tools/c64sim/sample-disk.mjs) the tests of the test machine and of the drive's DOS read, and
// tools/vice-sample-disk.mjs plays on VICE.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tokenize } from './basic-tokenize.mjs';
import { readD64 } from './d64-write.mjs';
import { SAMPLE_FILES, sampleDisk } from './c64sim/sample-disk.mjs';

test('the sample disk is SAMPLE DISK, id SD, with its three programs in order', () => {
  const image = sampleDisk();
  assert.equal(image.length, 174848);
  const disk = readD64(image);
  assert.equal(disk.name, 'SAMPLE DISK');
  assert.equal(disk.id, 'SD');
  assert.deepEqual(disk.files.map((file) => file.name), ['MENU', 'SAMPLE', 'SAMPLE BASIC']);
  SAMPLE_FILES.forEach(([, listing], i) => {
    const prg = tokenize(readFileSync(new URL(`fixtures/${listing}`, import.meta.url), 'utf8'));
    assert.deepEqual(Buffer.from(disk.files[i].data), Buffer.from(prg), listing);
  });
});

test('SAMPLE covers address 2100, which the VERIFY test changes', () => {
  const { data } = readD64(sampleDisk()).files[1];
  assert.ok(0x0801 + data.length - 2 > 2100);
});
