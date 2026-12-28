// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the helpers of tools/c64sim/rig.mjs that type lines: they type a line of 79 characters, which the screen
// editor enters whole, and refuse a longer one. Mapping the Commodore 64 & 64C (Sheldon Leemon, COMPUTE!
// Publications), https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt,
// says under CHRIN that a line of more than 80 characters starts a new logical line, and that only the last one before
// RETURN is read. The 80th character itself moves the cursor to that new line, as "The Screen" in
// docs/designs/own-roms/kernal.md says, so the longest line that is read whole has 79.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { booted, direct, program, typedRows } from './c64sim/rig.mjs';
import { romTest } from './test-needs.mjs';

// A line of `length` characters that begins with `start` and ends with PRINT 7.
function lineOf(length, start = '') {
  const [head, tail] = [`${start}A$="`, '":PRINT 7'];
  return `${head}${'X'.repeat(length - head.length - tail.length)}${tail}`;
}

for (const ntsc of [false, true]) {
  romTest(`${ntsc ? 'NTSC' : 'PAL'}: direct, program and typedRows enter a line of 79 characters whole`, () => {
    const line = lineOf(79);
    assert.equal(line.length, 79);
    // The first row that direct returns is the second one of the typed line.
    assert.deepEqual(direct(booted({ ntsc }), line).slice(1), [' 7']);
    assert.deepEqual(program(booted({ ntsc }), [lineOf(79, '10 '), '20 PRINT 8']), [' 7', ' 8']);
    // After a reset the cursor is on row 6: the line takes rows 6 and 7.
    assert.equal(typedRows(booted({ ntsc }), [line], 10)[8], ' 7');
  });
}

test('direct, program and typedRows refuse a line of 80 characters by name, before they type anything', () => {
  const typed = [];
  const c64 = { c64: { ram: new Uint8Array(0x10000) }, type: (text) => typed.push(text) };
  const line = lineOf(80);
  const refused = { name: 'RangeError', message: `a typed line holds at most 79 characters, not 80: ${line}` };
  assert.throws(() => direct(c64, line), refused);
  assert.throws(() => program(c64, ['10 PRINT 8', line]), refused);
  assert.throws(() => typedRows(c64, ['PRINT 8', line], 10), refused);
  assert.deepEqual(typed, []);
});
