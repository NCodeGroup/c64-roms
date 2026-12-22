// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The BASIC programs published times are for, and the function that runs one on the test machine and times it.
// docs/designs/own-roms/timings.md names each program's source. The statements, their spaces and their line numbers are
// the published ones, because each takes time, but for the three corrections to Personal Computer World's listings that
// the annex names; the text after a REM is this project's.

import { tokenize } from './basic-tokenize.mjs';
import { screenRows } from './c64sim/rig.mjs';

// 0 while the KERNAL waits for a key, as when READY. shows: Mapping the Commodore 64 & 64C, location 204, page 39.
const CURSOR_OFF = 0xcc;
const LIMIT = 200000000;

/** Creative Computing's benchmark, March 1984, page 6. */
export const CREATIVE_COMPUTING = `
10 rem square roots, squares and random numbers
20 for n=1 to 100: a=n
30 for i=1 to 10
40 a=sqr(a): r=r+rnd(1)
50 next i
60 for i=1 to 10
70 a=a^2: r=r+rnd(1)
80 next i
90 s=s+a: next n
100 print abs(1010-s/5)
110 print abs(1000-r)
`;

/** The delay loop of the Programmer's Reference Guide, page 89. */
export const DELAY_LOOP = '1 ti$ = "000000": for j=1 to 10000: next: print ti$\n';

/** Benchmarks 1 to 8 of Personal Computer World, December 1983, page 238. */
export const PCW = [
  `
100 rem a loop
110 print "s"
120 for k = 1 to 1000
130 next k
140 print "e"
150 end
`,
  `
100 rem a loop of if and then
110 print "s"
120 k = 0
130 k = k + 1
140 if k < 1000 then 130
150 print "e"
160 end
`,
  `
100 rem arithmetic on a variable
110 print "s"
120 k = 0
130 k = k + 1
140 a = k / k * k + k - k
150 if k < 1000 then 130
160 print "e"
170 end
`,
  `
100 rem arithmetic on numbers
110 print "s"
120 k = 0
130 k = k + 1
140 a = k / 2 * 3 + 4 - 5
150 if k < 1000 then 130
160 print "e"
170 end
`,
  `
100 rem a subroutine
110 print "s"
120 k = 0
130 k = k + 1
140 a = k / 2 * 3 + 4 - 5
150 gosub 190
160 if k < 1000 then 130
170 print "e"
180 end
190 return
`,
  `
100 rem a loop in the loop
110 print "s"
120 k = 0
130 dim m(5)
140 k = k + 1
150 a = k / 2 * 3 + 4 - 5
160 gosub 220
170 for l = 1 to 5
180 next l
190 if k < 1000 then 140
200 print "e"
210 end
220 return
`,
  `
100 rem an array
110 print "s"
120 k = 0
130 dim m(5)
140 k = k + 1
150 a = k / 2 * 3 + 4 - 5
160 gosub 230
170 for l = 1 to 5
180 m(l) = a
190 next l
200 if k < 1000 then 140
210 print "e"
220 end
230 return
`,
  `
100 rem a power, a logarithm and a sine
110 print "s"
120 k = 0
130 k = k + 1
140 a = k ^ 2
150 b = log(k)
160 c = sin(k)
170 if k < 1000 then 130
180 print "e"
190 end
`,
];

/**
 * Loads a listing into a machine that shows READY., types RUN and runs until READY. shows again. Returns the `cycles`
 * from the RETURN key to then and the `rows` the program printed. Throws when the program stops with an error.
 */
export function runListing(m, listing) {
  const { c64 } = m;
  m.load(tokenize(listing));
  m.type('\x93RUN\r');
  const from = c64.cycles;
  m.runUntil(() => c64.ram[CURSOR_OFF] !== 0, LIMIT);
  m.runUntil(() => c64.ram[CURSOR_OFF] === 0, LIMIT);
  const cycles = c64.cycles - from;
  const rows = screenRows(m).filter((row) => row !== '');
  if (rows[0] !== 'RUN' || rows.at(-1) !== 'READY.' || rows.some((row) => row.startsWith('?'))) {
    throw new Error(`the program stopped; the screen:\n${rows.join('\n')}`);
  }
  return { cycles, rows: rows.slice(1, -1) };
}
