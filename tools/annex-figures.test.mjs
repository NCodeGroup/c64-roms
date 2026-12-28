// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests how the annexes' cycle figures are read and held to a count (tools/annex-figures.mjs).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertCounted, figures, figuresIn } from './annex-figures.mjs';

test('figuresIn reads the numbers where the text has a #, across line breaks and with commas', () => {
  const prose = 'A filling takes about\n54,000 to 1,252,000 cycles (`x`), or 97.';
  assert.deepEqual(figuresIn(prose, 'takes about # to # cycles (`x`)'), [54000, 1252000]);
  assert.deepEqual(figuresIn(prose, 'or #.'), [97]);
});

test('figuresIn fails for a text that is missing or there twice', () => {
  assert.throws(() => figuresIn('5 cycles', '# looks'), /"# looks" is there 0 times, not once/);
  assert.throws(() => figuresIn('5 cycles, 6 cycles', '# cycles'), /"# cycles" is there 2 times, not once/);
});

test("assertCounted passes on the annex's own numbers, and otherwise names each text that has a wrong one", () => {
  const release = ['iec.md', 'then CLK and DATA, after # µs'];
  const turn = ['dos1541.md', 'where a turn of the disk is #.'];
  const says = (annex, text) => `docs/designs/own-roms/${annex} says "${text}", and the count on the built ROMs gives`;
  const wrong = [
    `${says('iec.md', 'then CLK and DATA, after 100 µs')} "then CLK and DATA, after 12,345 µs": correct the annex`,
    `${says('dos1541.md', 'where a turn of the disk is 200,000.')} 1 and 23,456: correct the annex`,
  ];
  assertCounted([...release, [100]], [...turn, [200000]]);
  assert.throws(
    () => assertCounted([...release, [12345]], ['iec.md', '| # | 128 | Device', [7]], [...turn, [1, 23456]]),
    { message: wrong.join('\n') },
  );
  assert.throws(() => figures('iec.md', 'no such text'), /own-roms\/iec\.md: "no such text" is there 0 times/);
});
