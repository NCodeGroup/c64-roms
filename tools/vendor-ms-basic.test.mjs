// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests that vendor/ms-basic/ holds Microsoft's files byte for byte: each file's SHA-256 is its pin, the folder holds
// nothing else, and its README.md names each pin.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const FOLDER = new URL('../vendor/ms-basic/', import.meta.url);
const PINS = {
  'm6502.asm': '8f9e48dcae34eefce0462f1e7c4379dfe2c8aa98c0b772041d9989b40bcbff3b',
  LICENSE: '561ee3b30fa5ad0b65e542e85212960769eb9b26d68dca285b739486fa2ce10a',
};

test('each vendored file is byte for byte its pinned download', () => {
  for (const [name, sha256] of Object.entries(PINS)) {
    const bytes = readFileSync(new URL(name, FOLDER));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, name);
  }
});

test('the folder holds the pinned files and a README.md that names each pin', () => {
  assert.deepEqual(readdirSync(FOLDER).sort(), ['LICENSE', 'README.md', 'm6502.asm']);
  const readme = readFileSync(new URL('README.md', FOLDER), 'utf8');
  for (const sha256 of Object.values(PINS)) assert.ok(readme.includes(sha256), sha256);
});
