// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Types the programs of tools/roms-compare-programs.mjs on this repository's ROMs and on the ROMs of a person who has
// them, each set on a test machine of its own, and prints where the two screens differ. A person runs it, on their own
// machine, or a maintainer has an agent run it there, as ADR-1043 says: no test and no CI job gives it another maker's
// ROM. ADR-1028 says what the report may hold: the typed lines and the rows of text they leave on the screen. So
// nothing here prints a byte, a size, a checksum, an address, an instruction or a time of a ROM that was supplied, nor
// the test machine's own error for one, and nothing here writes a file. docs/designs/own-roms/comparison.md says how to
// use it and to share a report.
//
// Usage: node tools/roms-compare.mjs --kernal <file> --basic <file> [--dos1541 <file>] [--ntsc]
//
//   --kernal <file>   the KERNAL ROM to compare with, 8192 bytes
//   --basic <file>    the BASIC ROM to compare with, 8192 bytes
//   --dos1541 <file>  the 1541's ROM for that machine's drive, 16384 bytes; this repository's without it
//   --ntsc            NTSC machines; PAL without it

import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tokenize } from './basic-tokenize.mjs';
import { loadRoms, Machine } from './c64sim/machine.mjs';
import { writeD64 } from './d64-write.mjs';
import { DISK, KEYS, PROGRAMS } from './roms-compare-programs.mjs';

const ROOT = join(import.meta.dirname, '..');
const USAGE = 'Usage: node tools/roms-compare.mjs --kernal <file> --basic <file> [--dos1541 <file>] [--ntsc]';

// The options that name a ROM, the slot of the machine each fills and the bytes it has.
const ROM_OPTIONS = {
  '--kernal': { slot: 'kernal', size: 8192 },
  '--basic': { slot: 'basic', size: 8192 },
  '--dos1541': { slot: 'drive', size: 16384 },
};

// The published locations read to tell that BASIC waits for a key, as docs/designs/own-roms/kernal.md lists them: 0 in
// the first while the cursor blinks, and 0 in the second while its reversed phase isn't on the screen.
const CURSOR_OFF = 0xcc;
const CURSOR_REVERSED = 0xcf;

const SCREEN = 0x0400;
const ROWS = 25;
const COLUMNS = 40;

// In cycles: how long READY. may take after a reset, how often the screen is looked at until then, the tenth of a
// second BASIC gets to begin its wait for a key behind READY., and how long a typed line may run, a minute of the
// C64's time.
const START_LIMIT = 10_000_000;
const START_LOOK = 20_000;
const START_SETTLE = 100_000;
const LINE_LIMIT = 60_000_000;

/** The options of a command line: { ntsc, files }, with a path for each ROM slot named. */
export function parseArguments(argv) {
  const options = { ntsc: false, files: {} };
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at];
    if (argument === '--ntsc') {
      options.ntsc = true;
    } else if (Object.hasOwn(ROM_OPTIONS, argument)) {
      at += 1;
      if (argv[at] === undefined) throw new Error(`${argument} needs a file.\n${USAGE}`);
      options.files[ROM_OPTIONS[argument].slot] = argv[at];
    } else {
      throw new Error(`"${argument}" is no option.\n${USAGE}`);
    }
  }
  if (!options.files.kernal || !options.files.basic) {
    throw new Error(`--kernal and --basic are both needed: each calls the other at addresses of its own.\n${USAGE}`);
  }
  return options;
}

// Whether `path` lies in `folder`, by the identity of the folders above it, so that two names of one folder, such as
// two cases of it on a file system that ignores case, count as one.
function liesIn(path, folder) {
  const { dev, ino } = statSync(folder, { bigint: true });
  for (let at = path; ; at = dirname(at)) {
    const entry = statSync(at, { bigint: true });
    if (entry.dev === dev && entry.ino === ino) return true;
    if (dirname(at) === at) return false;
  }
}

/** The bytes of a supplied ROM, which must have its slot's size and lie outside the repository's folder. */
export function readRom(slot, file, root = ROOT) {
  const [option, { size }] = Object.entries(ROM_OPTIONS).find(([, entry]) => entry.slot === slot);
  const path = realpathSync(file);
  if (liesIn(path, root)) {
    throw new Error(`${file} is inside this repository: keep it elsewhere, so that no commit takes it in.`);
  }
  const bytes = readFileSync(path);
  if (bytes.length !== size) throw new Error(`${option} takes a file of ${size} bytes, and ${file} isn't one.`);
  return new Uint8Array(bytes);
}

/** A line as the characters that are typed: each key in braces is its PETSCII code. */
export function keys(line) {
  return line.replace(/\{([^}]*)\}/g, (_, name) => {
    if (!Object.hasOwn(KEYS, name)) throw new Error(`{${name}} is no key of tools/roms-compare-programs.mjs.`);
    return String.fromCharCode(KEYS[name]);
  });
}

// A screen code below 128 as text: "^" for the up arrow, as listings write it, and {$xx} for a sign that ASCII lacks.
function character(code) {
  if (code < 32 && code !== 28 && code !== 31) return String.fromCharCode(0x40 + code);
  if (code >= 32 && code < 64) return String.fromCharCode(code);
  return `{$${code.toString(16).toUpperCase().padStart(2, '0')}}`;
}

/** The screen's rows as text, with {rvon} and {rvof} around reversed characters. */
export function screenRows(ram) {
  const rows = [];
  for (let row = 0; row < ROWS; row += 1) {
    let text = '';
    let reversed = false;
    for (const code of ram.subarray(SCREEN + row * COLUMNS, SCREEN + (row + 1) * COLUMNS)) {
      if ((code >= 128) !== reversed) text += reversed ? '{rvof}' : '{rvon}';
      reversed = code >= 128;
      text += character(code & 0x7f);
    }
    rows.push(reversed ? `${text}{rvof}` : text.trimEnd());
  }
  return rows;
}

const diskImage = () => writeD64({
  name: DISK.name,
  id: DISK.id,
  files: DISK.files.map(([name, listing]) => ({ name, data: tokenize(listing) })),
});

/** A machine with the ROMs of `roms` after a reset, once BASIC waits for a key. */
export function start(roms, { ntsc = false, disk = false } = {}) {
  const { kernal, basic, chargen, drive } = roms;
  const m = new Machine({ kernal, basic, chargen, ntsc, ...(disk ? { drive, disk: diskImage() } : {}) });
  m.reset();
  while (!screenRows(m.c64.ram).includes('READY.')) {
    if (m.c64.cycles > START_LIMIT) throw new Error('READY. never showed.');
    m.run(START_LOOK);
  }
  m.run(START_SETTLE);
  return m;
}

// Types a line and RETURN, and runs until BASIC waits for a key again.
function enter(m, line) {
  const { ram } = m.c64;
  m.type(`${keys(line)}\r`);
  m.runUntil(() => ram[CURSOR_OFF] !== 0, LINE_LIMIT);
  m.runUntil(() => ram[CURSOR_OFF] === 0 && ram[CURSOR_REVERSED] === 0, LINE_LIMIT);
}

/**
 * The screens that a program leaves on a set of ROMs, one for each line it types. There are fewer when a line doesn't
 * come back to BASIC: why is told to nobody, because the test machine's error can name an address and an instruction of
 * the ROM.
 */
export function play(roms, program, { ntsc = false } = {}) {
  const screens = [];
  try {
    const m = start(roms, { ntsc, disk: program.disk });
    for (const line of program.lines ?? []) enter(m, line);
    for (const line of program.typed) {
      enter(m, `{clr}${line}`);
      screens.push(screenRows(m.c64.ram));
    }
  } catch {
    // The screens so far are the answer.
  }
  return screens;
}

/**
 * What differs between two lists of screens, as { line, rows } for each typed line whose screens differ: `rows` holds
 * { row, ours, supplied } for each row that does. For a line that came back on one set alone it is { line, stopped },
 * which names the other set, `ours` or `supplied`. The lines behind one that didn't come back are left out.
 */
export function differences(typed, ours, supplied) {
  const found = [];
  for (const [index, line] of typed.entries()) {
    const [a, b] = [ours[index], supplied[index]];
    if (!a || !b) {
      if (a || b) found.push({ line, stopped: a ? 'supplied' : 'ours' });
      break;
    }
    const rows = a.map((text, row) => ({ row: row + 1, ours: text, supplied: b[row] }))
      .filter((entry) => entry.ours !== entry.supplied);
    if (rows.length > 0) found.push({ line, rows });
  }
  return found;
}

/** Plays each program on both sets and returns { program, found } for each. */
export function compare(ours, supplied, { ntsc = false, programs = PROGRAMS } = {}) {
  return programs.map((program) => ({
    program,
    found: differences(program.typed, play(ours, program, { ntsc }), play(supplied, program, { ntsc })),
  }));
}

const STOPPED = {
  ours: 'The C64 ROMs did not come back to wait for a key.',
  supplied: 'The supplied ROMs did not come back to wait for a key.',
};

/** The report: each program that differs, its lines, and both texts of each row that differs. */
export function report(results, { ntsc = false, drive = false } = {}) {
  const lines = [
    `C64 ROMs beside supplied ROMs, on ${ntsc ? 'NTSC' : 'PAL'} test machines`,
    `The supplied machine's drive runs ${drive ? 'the supplied 1541 ROM' : "this repository's 1541 ROM"}.`,
  ];
  const differing = results.filter(({ found }) => found.length > 0);
  for (const { program, found } of differing) {
    lines.push('', program.name, ...(program.lines ?? []).map((line) => `    ${line}`));
    for (const { line, rows, stopped } of found) {
      lines.push(`  ${line}`);
      if (stopped) lines.push(`    ${STOPPED[stopped]}`);
      for (const { row, ours, supplied } of rows ?? []) {
        lines.push(`    row ${String(row).padStart(2)}  C64 ROMs |${ours}`, `            supplied |${supplied}`);
      }
    }
  }
  lines.push('', `${differing.length} of ${results.length} programs differ.`,
    'This report holds the lines typed and the text they left on the screen, and nothing else of the supplied ROMs.',
    'How to share it: docs/designs/own-roms/comparison.md');
  return lines.join('\n');
}

/** Compares the ROMs that a command line names with this repository's and returns the report. */
export function run(argv) {
  const { ntsc, files } = parseArguments(argv);
  const ours = loadRoms('c64-roms');
  const supplied = { ...ours };
  for (const [slot, file] of Object.entries(files)) supplied[slot] = readRom(slot, file);
  try {
    start(supplied, { ntsc });
  } catch {
    throw new Error('The supplied ROMs did not come to READY. on the test machine: check that each option names the ' +
      'ROM it asks for, and that the KERNAL and BASIC are a pair.');
  }
  return report(compare(ours, supplied, { ntsc }), { ntsc, drive: Boolean(files.drive) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(run(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
