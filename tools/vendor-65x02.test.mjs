// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/vendor-65x02.mjs, which takes the first tests of SingleStepTests' 6502 test files, and that
// vendor/65x02/ holds what it wrote: each file's SHA-256 is its pin, the folder holds nothing else, and its README.md
// names each pin.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { firstTests } from './vendor-65x02.mjs';

const FOLDER = new URL('../vendor/65x02/', import.meta.url);
const PINS = {
  '6502.jsonl': '7ce2350ee90898ef41de99c7914461f56a53e260f9ac5c5d335a14dccfb7e7cf',
  LICENSE: '5fb64d1f2e4d74fabc85c768e1f6ffa73b95dc93e217c55acfe7e4a89ba32b04',
};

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

test('each vendored file is byte for byte what the tool wrote from the pinned commit', () => {
  for (const [name, sha256] of Object.entries(PINS)) {
    const bytes = readFileSync(new URL(name, FOLDER));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, name);
  }
});

test('the folder holds the pinned files and a README.md that names each pin', () => {
  assert.deepEqual(readdirSync(FOLDER).sort(), ['6502.jsonl', 'LICENSE', 'README.md']);
  const readme = readFileSync(new URL('README.md', FOLDER), 'utf8');
  for (const sha256 of Object.values(PINS)) assert.ok(readme.includes(sha256), sha256);
});
