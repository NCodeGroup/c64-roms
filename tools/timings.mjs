// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Measures the built ROMs' timings on the test machine, PAL and NTSC, and prints each beside its published figure and
// whether it matches by ADR-1007: a counted figure exactly, a timed one within 10%, and one without a source never. The
// annex docs/designs/own-roms/timings.md gives each figure's source and what is measured. A timing is an entry of
// TIMINGS.
//
// Usage: node tools/timings.mjs    after ./build/build.ps1

import { pathToFileURL } from 'node:url';
import { CREATIVE_COMPUTING, DELAY_LOOP, PCW, runListing } from './basic-benchmarks.mjs';
import { booted, screenRows } from './c64sim/rig.mjs';
import { writeD64 } from './d64-write.mjs';

/** Each machine's clock in cycles a second. */
export const CLOCKS = { PAL: 985248, NTSC: 1022730 };

const SPACE = 60;
const LIMIT = 30000000;
const LOAD_LIMIT = 200000000;

// The zero page that is read, as docs/designs/own-roms/kernal.md lists it: the clock, highest byte first, the address
// after the last byte loaded, low byte first, the screen address of the first row of the cursor's logical line, low
// byte first, the cursor's column in that line and the cursor's row.
const TI = 0xa0;
const LOAD_END = 0xae;
const LINE = 0xd1;
const COLUMN = 0xd3;
const ROW = 0xd6;

// Where the file on the disk loads, and the bytes of a file in each block.
const PROGRAM = 0x0801;
const BLOCK = 254;

// What is counted for each timing: the clock's jiffies, the blink's changes, a held key's repeats and the interrupts.
const TICKS = 300;
const BLINKS = 8;
const REPEATS = 6;
const INTERRUPTS = 240;

/** A figure someone counted: only the same number matches it. */
export function counted(value, text = String(value)) {
  return { text, low: value, high: value, slack: 0 };
}

/** A figure someone timed, printed as `text`, which stands for `low` to `high`: 10% beyond either end matches it. */
export function timed(low, high, text) {
  return { text, low, high, slack: 0.1 };
}

/** A figure whose source doesn't say who took it: it is printed as `text` and judges nothing. */
export function uncited(text) {
  return { text, uncited: true };
}

/** The verdict on a timing's samples beside its figure; `kept` says why the ROMs keep a timing that differs. */
export function judge(samples, figure, kept) {
  if (!figure) return 'no published figure';
  if (figure.uncited) return 'no verdict: uncited';
  const low = figure.low * (1 - figure.slack);
  const high = figure.high * (1 + figure.slack);
  if (samples.length > 0 && samples.every((sample) => sample >= low && sample <= high)) return 'matches';
  return kept ? `differs: ${kept}` : 'differs';
}

/** The samples as text: the most frequent one, with the lowest and the highest when they aren't all the same. */
export function summary(samples, show = String) {
  const counts = new Map();
  for (const sample of samples) counts.set(sample, (counts.get(sample) ?? 0) + 1);
  const [usual] = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (counts.size === 1) return show(usual);
  return `${show(usual)} (${show(Math.min(...samples))} to ${show(Math.max(...samples))})`;
}

const jiffies = (m) => (m.c64.ram[TI] << 16) | (m.c64.ram[TI + 1] << 8) | m.c64.ram[TI + 2];

// The jiffies between each of `count + 1` changes, one after the other, of what `read` returns.
function gaps(m, read, count) {
  const at = [];
  while (at.length <= count) {
    const last = read();
    m.runUntil(() => read() !== last, LIMIT);
    at.push(jiffies(m));
  }
  return at.slice(1).map((value, index) => value - at[index]);
}

// The jiffies the clock counts in a minute, to the nearest whole one, worked out from the time TICKS of them take.
function jiffiesAMinute(m, clock) {
  const start = jiffies(m);
  m.runUntil(() => jiffies(m) > start, LIMIT);
  const from = m.c64.cycles;
  m.runUntil(() => jiffies(m) > start + TICKS, LIMIT);
  return [Math.round((TICKS * 60 * clock) / (m.c64.cycles - from))];
}

// The jiffies between changes of the character at the cursor, whose bit 7 the blink flips.
function blink(m) {
  const { ram } = m.c64;
  return gaps(m, () => ram[(ram[LINE] | (ram[LINE + 1] << 8)) + ram[COLUMN]] & 0x80, BLINKS);
}

// The jiffies between the characters a held SPACE enters, each of which moves the cursor one column.
function repeats(m) {
  const { ram, keys } = m.c64;
  m.runUntil(() => ram[COLUMN] === 0, LIMIT);
  keys.add(SPACE);
  return gaps(m, () => ram[COLUMN], REPEATS);
}

// The CPU's cycles in each of INTERRUPTS interrupts, from taking it to the end of its RTI, which puts the stack pointer
// back. The cycles the VIC-II takes from the CPU aren't counted.
function interrupts(m, key) {
  const { cpu, keys } = m.c64;
  if (key !== undefined) {
    keys.add(key);
    m.run(100000);
  }
  const samples = [];
  while (samples.length < INTERRUPTS) {
    m.runUntil(() => cpu.irq && !cpu.i, LIMIT);
    const { sp, cycles } = cpu;
    m.step();
    m.runUntil(() => cpu.sp === sp, LIMIT);
    samples.push(cpu.cycles - cycles);
  }
  return samples;
}

// A disk with one file of `blocks` full blocks. The bytes after its two-byte load address are zeros, so BASIC finds
// no program line after the LOAD.
function diskOf(blocks) {
  const data = new Uint8Array(blocks * BLOCK);
  data.set([PROGRAM & 0xff, PROGRAM >> 8]);
  return writeD64({ name: 'TIMINGS', id: '01', files: [{ name: 'FILE', data }] });
}

/**
 * The jiffies the clock misses while `run` runs the machine: the times CIA 1's timer A reaches its end, one for each
 * jiffy, less the jiffies counted. An interrupt asked for as the count begins or ends is served first, so a jiffy that
 * is only late isn't lost: the KERNAL's handler counts it before it reads $DC0D, which ends the request.
 */
export function lostJiffies(m, run) {
  const { c64 } = m;
  const { cia1 } = c64;
  const served = () => m.runUntil(() => !cia1.irq, LIMIT);
  served();
  const from = c64.cycles;
  const start = jiffies(m);
  const left = cia1.counterA;
  run();
  served();
  const ends = (c64.cycles - from - left + cia1.counterA) / (cia1.latchA + 1);
  return ends - (jiffies(m) - start);
}

// Loads the file of diskOf(blocks), from the moment the editor takes RETURN to the READY. after the LOAD: the cycles
// it took and the jiffies TI lost in them.
function load(m, blocks) {
  const { c64 } = m;
  const { ram } = c64;
  m.type('\x93LOAD"*",8,1\r');
  const from = c64.cycles;
  let cycles;
  const lost = lostJiffies(m, () => {
    m.runUntil(() => ram[ROW] > 1 && ram[COLUMN] === 0 && screenRows(m)[ram[ROW] - 1] === 'READY.', LOAD_LIMIT);
    cycles = c64.cycles - from;
  });
  if ((ram[LOAD_END] | (ram[LOAD_END + 1] << 8)) !== PROGRAM + blocks * BLOCK - 2) {
    throw new Error(`LOAD of ${blocks} blocks didn't load the whole file; the screen:\n${m.screenText()}`);
  }
  return { cycles, lost };
}

// The seconds the clock counts from a program's TI$ = "000000" until READY. shows.
function clockOf(m, listing) {
  runListing(m, listing);
  return [jiffies(m) / 60];
}

// The times of a C64 in Wikipedia's table, which names no one who took them, for PCW's benchmarks 1 to 8.
const PCW_TIMES = ['1.2', '9.3', '17.6', '19.5', '21.0', '29.5', '47.5', '119.3'];

const seconds = (value) => value.toFixed(2);
const hexadecimal = (value) => `$${value.toString(16).toUpperCase().padStart(4, '0')}`;
const both = (figure) => ({ PAL: figure, NTSC: figure });

// The timing of a LOAD of `blocks` blocks, whose published time is a number of whole seconds.
const loadTime = (blocks, published) => ({
  name: `LOAD of ${blocks} blocks, seconds`,
  published: both(timed(published - 0.5, published + 0.5, String(published))),
  kept: 'accepted, ADR-1008',
  show: seconds,
  disk: () => diskOf(blocks),
  measure: (m, clock) => [load(m, blocks).cycles / clock],
});

/**
 * The timings, in the order they are printed. `measure(m, clock)` takes a machine that has just shown READY. and its
 * clock's cycles a second, and returns the samples. `published` holds the figure of each machine that has one, `show`
 * writes a sample as text, and `kept` says why the ROMs keep a timing that differs. The machine has a drive only when
 * `disk` is given, which makes the image of the disk in it.
 */
export const TIMINGS = [
  {
    name: 'Reset to READY., seconds',
    published: both(timed(1.5, 2.5, 'about 2')),
    kept: 'faster by choice, ADR-1008',
    show: seconds,
    measure: (m, clock) => [m.c64.cycles / clock],
  },
  {
    name: "CIA 1 timer A's latch",
    published: { PAL: counted(0x4025, '$4025'), NTSC: counted(0x4295, '$4295') },
    show: hexadecimal,
    measure: (m) => [m.c64.cia1.latchA],
  },
  { name: 'Clock, jiffies a minute', published: both(counted(3600)), measure: jiffiesAMinute },
  { name: 'Cursor blink, jiffies a change', published: both(counted(20)), measure: blink },
  {
    name: 'Held key, jiffies to its first repeat',
    published: both(counted(22)),
    measure: (m) => repeats(m).slice(0, 1),
  },
  {
    name: 'Held key, jiffies between later repeats',
    published: both(counted(4)),
    measure: (m) => repeats(m).slice(1),
  },
  { name: 'Interrupt with no key down, cycles', published: {}, measure: (m) => interrupts(m) },
  { name: 'Interrupt with SPACE held, cycles', published: {}, measure: (m) => interrupts(m, SPACE) },
  loadTime(8, 7),
  loadTime(31, 21),
  loadTime(122, 75),
  {
    name: 'LOAD of 8 blocks, jiffies TI loses',
    published: {},
    disk: () => diskOf(8),
    measure: (m) => [load(m, 8).lost],
  },
  {
    name: 'Creative Computing benchmark, seconds',
    published: both(timed(112.5, 113.5, '1:53')),
    show: seconds,
    measure: (m, clock) => [runListing(m, CREATIVE_COMPUTING).cycles / clock],
  },
  {
    name: 'Delay loop of 10,000 passes, seconds',
    published: both(timed(11, 12, '000011')),
    show: seconds,
    measure: (m) => clockOf(m, DELAY_LOOP),
  },
  ...PCW.map((listing, index) => ({
    name: `PCW benchmark ${index + 1}, seconds`,
    published: both(uncited(PCW_TIMES[index])),
    show: seconds,
    measure: (m, clock) => [runListing(m, listing).cycles / clock],
  })),
];

/** Measures each of `timings` on both machines, a row for each: { name, machine, published, measured, verdict }. */
export function measureAll(timings = TIMINGS) {
  const rows = [];
  for (const { name, published, kept, show, disk, measure } of timings) {
    for (const [machine, clock] of Object.entries(CLOCKS)) {
      const samples = measure(booted({ ntsc: machine === 'NTSC', drive: Boolean(disk), disk: disk?.() }), clock);
      const figure = published[machine];
      rows.push({
        name,
        machine,
        published: figure ? figure.text : '-',
        measured: summary(samples, show),
        verdict: judge(samples, figure, kept),
      });
    }
  }
  return rows;
}

/** The rows as a table of text, one line for each under a line of headings. */
export function table(rows) {
  const lines = [
    ['Timing', 'Machine', 'Published', 'Measured', 'Verdict'],
    ...rows.map((row) => [row.name, row.machine, row.published, row.measured, row.verdict]),
  ];
  const widths = lines[0].map((_, column) => Math.max(...lines.map((line) => line[column].length)));
  return lines.map((line) => line.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd()).join('\n');
}

/** What is printed: the table of the rows, the error the drive's clock adds, and where the annex is. */
export function report(rows) {
  return [
    table(rows),
    '',
    "LOAD's times are up to 1.5% too long on PAL and up to 2.3% too short on NTSC: the test machine runs the drive at",
    "the C64's clock, ADR-1009.",
    'The source of each figure and what is measured: docs/designs/own-roms/timings.md',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(report(measureAll()));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
