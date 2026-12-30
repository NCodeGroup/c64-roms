// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The helpers every ROM test uses: labels from the built ROMs' label file, a machine with the C64 ROMs, and a
// machine that has finished the KERNAL's start-up.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findTass, readLabels, ROMS_OUT } from '../roms-build.mjs';
import { loadRoms, Machine } from './machine.mjs';

// Where the loop of a machine's idle() stands. A test that waits until the loop runs again compares the program counter
// with this address, never with the counter right after idle(1): an NMI that waits is taken first, and the counter is
// then its handler's.
export { IDLE_LOOP } from './machine.mjs';

const ROMS = new URL(`../../${ROMS_OUT}/`, import.meta.url);
const BUILD_HINT = 'run node tools/roms-build.mjs first';

let labels = null;

// The number a label of artifacts/roms/c64.lbl has; throws when there is none.
export function label(name) {
  if (!labels) {
    try {
      labels = readLabels(readFileSync(new URL('c64.lbl', ROMS), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      throw new Error(`${ROMS_OUT}/c64.lbl is missing: ${BUILD_HINT}`);
    }
  }
  if (!labels.has(name)) throw new Error(`no label ${name} in ${ROMS_OUT}/c64.lbl`);
  return labels.get(name);
}

let dosLabels = null;

// The number a label of artifacts/roms/dos1541.lbl has; throws when there is none.
export function dosLabel(name) {
  if (!dosLabels) {
    try {
      dosLabels = readLabels(readFileSync(new URL('dos1541.lbl', ROMS), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      throw new Error(`${ROMS_OUT}/dos1541.lbl is missing: ${BUILD_HINT}`);
    }
  }
  if (!dosLabels.has(name)) throw new Error(`no label ${name} in ${ROMS_OUT}/dos1541.lbl`);
  return dosLabels.get(name);
}

// The numbers that the first group of `pattern`, a regular expression with the flag g, finds in the annex `file` of the
// ROMs' design, with each run of white space read as one space: a test holds a figure the text gives to the ROMs with
// it. Throws when it finds none.
export function designFigures(file, pattern) {
  const text = readFileSync(new URL(`../../docs/designs/own-roms/${file}`, import.meta.url), 'utf8');
  const figures = [...text.replace(/\s+/g, ' ').matchAll(pattern)].map((match) => Number(match[1]));
  if (figures.length === 0) throw new Error(`docs/designs/own-roms/${file} holds nothing that matches ${pattern}`);
  return figures;
}

// Leaves the CPU to the KERNAL's instructions alone: the screen off, so the VIC-II stops it for no bad line, and
// CIA 1's interrupts masked. A time measured so is the shortest.
export function undisturbed({ c64 }) {
  c64.write(0xd011, c64.vic[0x11] & 0xef);
  c64.write(0xdc0d, 0x7f);
  c64.read(0xdc0d);
}

// A key pressed clear of the interrupt goes down with more than CLEAR_CYCLES cycles left to CIA 1's next one.
// CLEAR_LIMIT bounds the wait: it is more than the period of timer A, which times the interrupt and takes one cycle
// more than its latch, $4025 on PAL and $4295 on NTSC.
const CLEAR_CYCLES = 8000;
const CLEAR_LIMIT = 20000;

// Runs until timer A of CIA 1 has more than CLEAR_CYCLES cycles left, so a key pressed then goes down long before the
// next interrupt scans the keyboard.
export function runClearOfInterrupt(machine) {
  machine.runUntil(() => machine.c64.cia1.counterA > CLEAR_CYCLES, CLEAR_LIMIT);
}

// A machine with the built ROMs, which loadRoms reads; the drive's ROM and a disk go in only when `drive` is true.
export function machine({ ntsc = false, drive = false, disk } = {}) {
  const roms = loadRoms('c64-roms');
  const options = { kernal: roms.kernal, basic: roms.basic, chargen: roms.chargen, ntsc };
  if (drive) {
    options.drive = roms.drive;
    options.disk = disk;
  }
  return new Machine(options);
}

// A machine after reset, with BASIC's banner and READY. on the screen.
export function booted(options) {
  const c64 = machine(options);
  c64.reset();
  c64.waitForText('READY.', 3000000);
  return c64;
}

// A machine after reset, stopped where BASIC's cold start begins.
export function kernalReady(options) {
  const c64 = machine(options);
  c64.reset();
  const start = label('basic_cold');
  c64.runUntil((m) => m.c64.cpu.pc === start, 3000000);
  return c64;
}

// Assembles 64tass source in a folder of its own and returns the bytes it writes.
export function assemble(source) {
  const folder = mkdtempSync(join(tmpdir(), 'c64sim-'));
  try {
    writeFileSync(join(folder, 'source.asm'), source);
    execFileSync(findTass(), [
      '--quiet', '--case-sensitive', '-b', '--output', join(folder, 'source.bin'), join(folder, 'source.asm'),
    ]);
    return new Uint8Array(readFileSync(join(folder, 'source.bin')));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// Calls a routine in the machine's drive as a subroutine and returns its registers; steps the drive only.
export function callDrive(machine, address, { a = 0, x = 0, y = 0 } = {}, limit = 20000000) {
  const { drive } = machine;
  const { cpu, ram } = drive;
  ram[0x0100] = 0x00;
  ram[0x0100 + cpu.sp] = 0x00;
  ram[0x0100 + ((cpu.sp - 1) & 0xff)] = 0xff;
  cpu.sp = (cpu.sp - 2) & 0xff;
  cpu.pc = address;
  cpu.a = a;
  cpu.x = x;
  cpu.y = y;
  const start = drive.cycles;
  while (cpu.pc !== 0x0100) {
    if (drive.cycles - start >= limit) throw new Error(`the drive did not return after ${limit} cycles`);
    drive.step();
  }
  return { a: cpu.a, x: cpu.x, y: cpu.y, carry: cpu.c, cycles: drive.cycles - start };
}

// The most characters of a line, typed from the first column, that RETURN enters whole. The screen editor's line
// holds 80, but the 80th moves the cursor to a new line, and RETURN enters that one, without the 80 before it. What
// stands in front on the line, such as the prompt of an INPUT, counts against the 80: the helpers below count their
// strings alone.
const LINE_LIMIT = 79;

// A line as the helpers below type it, with its RETURN. Throws for a line longer than LINE_LIMIT.
function entered(line) {
  if (line.length > LINE_LIMIT) {
    throw new RangeError(`a typed line holds at most ${LINE_LIMIT} characters, not ${line.length}: ${line}`);
  }
  return `${line}\r`;
}

// Types one line in direct mode on a cleared screen and runs until READY. shows with the cursor at the start of
// the row below it. Returns the rows the line printed: those between the typed line and READY., the empty ones
// left out.
export function direct(c64, text, limit = 20000000) {
  const { ram } = c64.c64;
  const rows = () => screenRows(c64);
  c64.type(`\x93${entered(text)}`);
  c64.runUntil(() => ram[0xd6] > 1 && ram[0xd3] === 0 && rows()[ram[0xd6] - 1] === 'READY.', limit);
  return rows().slice(1, ram[0xd6] - 1).filter((row) => row !== '');
}

// Types NEW and each line of a program, clears the screen and types RUN, and runs until READY. shows with the cursor
// at the start of the row below it. Returns the rows the program printed: those between RUN and READY., the empty
// ones left out.
export function program(c64, lines, limit = 50000000) {
  const { ram } = c64.c64;
  const rows = () => screenRows(c64);
  const typed = lines.map(entered);
  c64.type('NEW\r');
  for (const line of typed) c64.type(line);
  c64.type('\x93RUN\r');
  c64.runUntil(() => ram[0xd6] > 1 && ram[0xd3] === 0 && rows()[ram[0xd6] - 1] === 'READY.', limit);
  return rows().slice(1, ram[0xd6] - 1).filter((row) => row !== '');
}

// Has CIA 2's timer A raise an NMI every 500 cycles, as RS-232's channel has it, with bit 0 in ENABL, $02A1. $0318
// leads to a handler at $C300 that reads $DD0D and returns. Gives the NMIs taken from now on, those in `blank` with the
// screen off, as it is for a transfer on the tape.
export function countNmis({ c64 }) {
  const nmis = { all: 0, blank: 0 };
  c64.ram.set([0x2c, 0x0d, 0xdd, 0x40], 0xc300);
  c64.ram.set([0x00, 0xc3], 0x0318);
  c64.ram[0x02a1] = 0x01;
  // BITTS, $B4, is $FF, as between two characters with none waiting: rs_hold waits while it is 11 or below.
  c64.ram[0xb4] = 0xff;
  for (const [register, value] of [[0xdd04, 0xf4], [0xdd05, 0x01], [0xdd0e, 0x11], [0xdd0d, 0x81]]) {
    c64.write(register, value);
  }
  const interrupt = c64.cpu.interrupt.bind(c64.cpu);
  c64.cpu.interrupt = (vector, brk) => {
    if (vector === 0xfffa) {
      nmis.all += 1;
      if ((c64.vic[0x11] & 0x10) === 0) nmis.blank += 1;
    }
    interrupt(vector, brk);
  };
  return nmis;
}

// The screen's 25 rows of text.
export function screenRows(c64) {
  return c64.screenText().split('\n');
}

// Types each string with a RETURN, runs until row `ready` is READY. with the cursor on the row below it, and returns
// the screen's rows.
export function typedRows(c64, typed, ready) {
  for (const line of typed.map(entered)) c64.type(line);
  c64.runUntil(() => c64.c64.ram[0xd6] === ready + 1 && screenRows(c64)[ready] === 'READY.', 3000000);
  return screenRows(c64);
}
