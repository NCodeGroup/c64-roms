// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The sample disk the tests of the test machine and of the drive's DOS read, and tools/vice-sample-disk.mjs plays on
// VICE: a .d64 named SAMPLE DISK, id SD, whose three programs are the BASIC V2 listings in tools/fixtures/, tokenized,
// in the order MENU, SAMPLE, SAMPLE BASIC.

import { readFileSync } from 'node:fs';
import { tokenize } from '../basic-tokenize.mjs';
import { writeD64 } from '../d64-write.mjs';

/** The sample disk's programs as [name on the disk, listing in tools/fixtures/]. */
export const SAMPLE_FILES = [
  ['MENU', 'menu.bas'],
  ['SAMPLE', 'sample.bas'],
  ['SAMPLE BASIC', 'sample-basic.bas'],
];

/** The sample disk as the bytes of a .d64. */
export function sampleDisk() {
  const files = SAMPLE_FILES.map(([name, listing]) => ({
    name,
    data: tokenize(readFileSync(new URL(`../fixtures/${listing}`, import.meta.url), 'utf8')),
  }));
  return writeD64({ name: 'SAMPLE DISK', id: 'SD', files });
}
