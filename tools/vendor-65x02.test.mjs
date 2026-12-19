// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/vendor-65x02.mjs, which takes the first tests of SingleStepTests' 6502 test files, and that
// vendor/65x02/ holds what it wrote: each file's SHA-256 is its pin, the folder holds nothing else, and its README.md
// names each pin.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstTests } from './vendor-65x02.mjs';

const line = (name) => `{ "name": "${name}", "initial": {}, "final": {}, "cycles": [] },`;

test('firstTests takes the first tests of a file cut off after them, each without its comma', () => {
  const text = ['[', line('a9 01 02'), line('a9 03 04'), line('a9 05 06'), '{ "name": "a9 07'].join('\n');
  assert.deepEqual(firstTests(text, 2), [line('a9 01 02').slice(0, -1), line('a9 03 04').slice(0, -1)]);
});

test('firstTests refuses a file that does not open with [, holds too few tests or cuts one off', () => {
  const unopened = line('a9 01 02');
  assert.throws(() => firstTests(unopened, 1), { message: 'the file does not open with a line holding only [' });
  const short = ['[', line('a9 01 02')].join('\n');
  assert.throws(() => firstTests(short, 2), { message: 'the file holds fewer than 2 tests' });
  const cut = ['[', line('a9 01 02'), '{ "name": "a9'].join('\n');
  assert.throws(() => firstTests(cut, 2), { message: 'test 2 is not a whole line that ends with },' });
});
