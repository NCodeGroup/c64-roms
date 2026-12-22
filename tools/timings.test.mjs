// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the report of the ROMs' timings (docs/designs/own-roms/timings.md): how a timing is judged, that every row is
// there for both machines, and that the clock and the cursor's blink have their published figures.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { romTest } from './test-needs.mjs';
import { counted, judge, measureAll, summary, table, timed, TIMINGS } from './timings.mjs';

test('a counted figure is matched by the same number only', () => {
  assert.equal(judge([20, 20], counted(20)), 'matches');
  assert.equal(judge([20, 21], counted(20)), 'differs');
  assert.equal(judge([19], counted(20)), 'differs');
  assert.equal(judge([], counted(20)), 'differs');
});

test('a timed figure is matched up to 10% beyond the times its text stands for', () => {
  // 75 seconds stands for 74.5 to 75.5, so 67.05 to 83.05 match.
  const figure = timed(74.5, 75.5, '75');
  for (const time of [67.06, 75, 83.04]) assert.equal(judge([time], figure), 'matches', `${time}`);
  for (const time of [67.04, 83.06]) assert.equal(judge([time], figure), 'differs', `${time}`);
});

test('a timing without a figure gets no verdict, and one the ROMs keep gives the reason', () => {
  assert.equal(judge([180], undefined), 'no published figure');
  assert.equal(judge([1], counted(2), 'by choice'), 'differs: by choice');
  assert.equal(judge([2], counted(2), 'by choice'), 'matches');
});

test('samples that differ are shown as the most frequent, the lowest and the highest', () => {
  assert.equal(summary([4, 4, 4]), '4');
  assert.equal(summary([180, 235, 180, 173]), '180 (173 to 235)');
  assert.equal(summary([0.0728], (value) => value.toFixed(2)), '0.07');
});

romTest('the report has a row for each timing on each machine', () => {
  const rows = measureAll();
  const lines = table(rows).split('\n');
  assert.equal(lines.length, 1 + 2 * TIMINGS.length);
  assert.match(lines[0], /^Timing +Machine +Published +Measured +Verdict$/);
  for (const name of [
    'Reset to READY., seconds',
    "CIA 1 timer A's latch",
    'Clock, jiffies a minute',
    'Cursor blink, jiffies a change',
    'Held key, jiffies to its first repeat',
    'Held key, jiffies between later repeats',
    'Interrupt with no key down, cycles',
    'Interrupt with SPACE held, cycles',
  ]) {
    const machines = rows.filter((row) => row.name === name).map((row) => row.machine);
    assert.deepEqual(machines, ['PAL', 'NTSC'], name);
  }
});

// The published figures the ROMs are held to, written out here so a change to the report's own can't loosen them.
const HELD = [
  ["CIA 1 timer A's latch", { PAL: '$4025', NTSC: '$4295' }],
  ['Clock, jiffies a minute', { PAL: '3600', NTSC: '3600' }],
  ['Cursor blink, jiffies a change', { PAL: '20', NTSC: '20' }],
];

for (const [name, figures] of HELD) {
  romTest(`${name}: the ROMs have the published figure on both machines`, () => {
    const rows = measureAll(TIMINGS.filter((timing) => timing.name === name));
    assert.deepEqual(rows.map((row) => row.machine), ['PAL', 'NTSC']);
    for (const { machine, published, measured, verdict } of rows) {
      assert.deepEqual([published, measured, verdict], [figures[machine], figures[machine], 'matches'], machine);
    }
  });
}
