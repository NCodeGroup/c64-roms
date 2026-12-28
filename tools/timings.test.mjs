// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the report of the ROMs' timings (docs/designs/own-roms/timings.md): how a timing is judged, how lost jiffies
// are counted, that every row is there for both machines, that the clock and the cursor's blink have their published
// figures, that LOAD keeps the limits of ADR-1008, and that BASIC runs the published programs within the limits of
// ADR-1007.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { booted } from './c64sim/rig.mjs';
import { romTest } from './test-needs.mjs';
import {
  counted, judge, lostJiffies, measureAll, report, summary, table, timed, TIMINGS, uncited,
} from './timings.mjs';

let measured;

// Every row, measured once for the tests that share it: the loads of 122 blocks take most of the time. The BASIC
// programs take half a minute to run, so their rows show a time given here. The tests at the end of this file run the
// ones a figure judges, and tools/basic-benchmarks.test.mjs runs the others with fewer passes.
const all = () => (measured ??= measureAll(TIMINGS.map((timing) => (
  /^(Creative|Delay|PCW) /.test(timing.name) ? { ...timing, measure: () => [1.5] } : timing
))));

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

test('an uncited figure gets no verdict, whatever the ROMs measure', () => {
  const figure = uncited('1.2');
  assert.equal(figure.text, '1.2');
  for (const time of [0.1, 1.2, 50]) assert.equal(judge([time], figure), 'no verdict: uncited', `${time}`);
});

test('samples that differ are shown as the most frequent, the lowest and the highest', () => {
  assert.equal(summary([4, 4, 4]), '4');
  assert.equal(summary([180, 235, 180, 173]), '180 (173 to 235)');
  assert.equal(summary([0.0728], (value) => value.toFixed(2)), '0.07');
});

test("the report states the error of the drive's clock once, under the table", () => {
  const rows = [{ name: 'A', machine: 'PAL', published: '1', measured: '1', verdict: 'matches' }];
  const text = report(rows);
  assert.ok(text.startsWith(`${table(rows)}\n\nLOAD's times are up to 1.5% too long on PAL and up to 2.3% too short`));
  assert.equal(text.split('ADR-1009').length, 2);
});

romTest('the jiffies lost are the ones the clock misses, wherever in a jiffy the count begins and ends', () => {
  for (const ntsc of [false, true]) {
    const m = booted({ ntsc });
    const { c64 } = m;
    const jiffy = c64.cia1.latchA + 1;
    // The clock runs undisturbed: each count of 2.3 jiffies begins elsewhere in a jiffy, and none is lost.
    for (let count = 0; count < 40; count += 1) {
      assert.equal(lostJiffies(m, () => m.run(Math.round(2.3 * jiffy))), 0, `count ${count}, ntsc ${ntsc}`);
    }
    // CIA 1's interrupts are masked for ten jiffies from the start of one: the CIA keeps one request for the ten ends
    // of its timer, so the clock counts one jiffy and misses nine.
    m.runUntil(() => c64.cia1.irq, 2 * jiffy);
    const masked = lostJiffies(m, () => {
      c64.write(0xdc0d, 0x7f);
      m.run(10 * jiffy);
      c64.write(0xdc0d, 0x81);
    });
    assert.equal(masked, 9, `ntsc ${ntsc}`);
  }
});

romTest('the report has a row for each timing on each machine', () => {
  const rows = all();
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
    'LOAD of 8 blocks, seconds',
    'LOAD of 31 blocks, seconds',
    'LOAD of 122 blocks, seconds',
    'LOAD of 8 blocks, jiffies TI loses',
    'Creative Computing benchmark, seconds',
    'Delay loop of 10,000 passes, seconds',
  ]) {
    const machines = rows.filter((row) => row.name === name).map((row) => row.machine);
    assert.deepEqual(machines, ['PAL', 'NTSC'], name);
  }
  ['1.2', '9.3', '17.6', '19.5', '21.0', '29.5', '47.5', '119.3'].forEach((published, index) => {
    const name = `PCW benchmark ${index + 1}, seconds`;
    const row = { name, published, measured: '1.50', verdict: 'no verdict: uncited' };
    assert.deepEqual(
      rows.filter((other) => other.name === name),
      ['PAL', 'NTSC'].map((machine) => ({ ...row, machine })),
    );
  });
});

// The published figures the ROMs are held to, written out here so a change to the report's own can't loosen them.
const HELD = [
  ["CIA 1 timer A's latch", { PAL: '$4025', NTSC: '$4295' }],
  ['Clock, jiffies a minute', { PAL: '3600', NTSC: '3600' }],
  ['Cursor blink, jiffies a change', { PAL: '20', NTSC: '20' }],
];

for (const [name, figures] of HELD) {
  romTest(`${name}: the ROMs have the published figure on both machines`, () => {
    const rows = all().filter((row) => row.name === name);
    assert.deepEqual(rows.map((row) => row.machine), ['PAL', 'NTSC']);
    for (const { machine, published, measured: value, verdict } of rows) {
      assert.deepEqual([published, value, verdict], [figures[machine], figures[machine], 'matches'], machine);
    }
  });
}

// COMPUTE!'s seconds for each number of blocks, and the limits ADR-1008 sets, 25% below and above them.
const LOADS = [
  [8, '7', 5.25, 8.75],
  [31, '21', 15.75, 26.25],
  [122, '75', 56.25, 93.75],
];

for (const [blocks, figure, low, high] of LOADS) {
  romTest(`LOAD of ${blocks} blocks takes ${low} to ${high} seconds on both machines`, () => {
    const rows = all().filter((row) => row.name === `LOAD of ${blocks} blocks, seconds`);
    assert.deepEqual(rows.map((row) => [row.machine, row.published]), [['PAL', figure], ['NTSC', figure]]);
    for (const { machine, measured: time } of rows) {
      assert.ok(Number(time) >= low && Number(time) <= high, `${time} seconds on ${machine}`);
    }
  });
}

// The limits ADR-1007 gives the programs whose published time has a source, in seconds, written out here too: 10% below
// 112.5 and above 113.5 for a time of 1:53, and 10% below 11 and above 12 for a TI$ of 000011.
const LIMITS = [
  ['Creative Computing benchmark, seconds', '1:53', 101.25, 124.85],
  ['Delay loop of 10,000 passes, seconds', '000011', 9.9, 13.2],
];

for (const [name, figure, low, high] of LIMITS) {
  romTest(`${name}: BASIC takes the published time within 10% on both machines`, () => {
    const rows = measureAll(TIMINGS.filter((timing) => timing.name === name));
    assert.deepEqual(rows.map((row) => row.machine), ['PAL', 'NTSC']);
    for (const { machine, published, measured, verdict } of rows) {
      assert.deepEqual([published, verdict], [figure, 'matches'], `${machine}: ${measured}`);
      assert.ok(Number(measured) >= low && Number(measured) <= high, `${machine}: ${measured}`);
    }
  });
}
