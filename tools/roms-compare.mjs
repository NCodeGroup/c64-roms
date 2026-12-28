// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Types the programs of tools/roms-compare-programs.mjs on this repository's ROMs and on the ROMs of a person who has
// them, each set on a test machine of its own, and prints where the two screens differ. A program with `saved` lines is
// saved on tape with each set, and each of the two tapes is loaded with both, as it was written and with its pulses at
// multiples of their lengths. A person runs it, on their own machine, or a maintainer has an agent run it there, as
// ADR-1043 says: no test and no CI job gives it another maker's ROM. ADR-1028, ADR-1052 and ADR-1059 say what the
// report may hold: the typed lines, the rows of text they leave on the screen and which set loaded which tape at which
// multiple. So nothing here prints a byte, a size, a checksum, an address, an instruction or a time of a ROM that was
// supplied, nor a pulse of a tape it wrote or the test machine's own error for one, and nothing here writes a file.
// docs/designs/own-roms/comparison.md says how to use it and to share a report.
//
// Usage: node tools/roms-compare.mjs --kernal <file> --basic <file> [--dos1541 <file>] [--ntsc] [--tapes]
//
//   --kernal <file>   the KERNAL ROM to compare with, 8192 bytes
//   --basic <file>    the BASIC ROM to compare with, 8192 bytes
//   --dos1541 <file>  the 1541's ROM for that machine's drive, 16384 bytes; this repository's without it
//   --ntsc            NTSC machines; PAL without it
//   --tapes           both sets also read the tapes that tools/roms-compare-tapes.mjs makes (ADR-1058)

import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tokenize } from './basic-tokenize.mjs';
import { loadRoms, Machine } from './c64sim/machine.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { writeD64 } from './d64-write.mjs';
import { DISK, KEYS, PROGRAMS } from './roms-compare-programs.mjs';
import { TAPES, makeTape, savedPrograms } from './roms-compare-tapes.mjs';

const ROOT = join(import.meta.dirname, '..');
const USAGE = 'Usage: node tools/roms-compare.mjs --kernal <file> --basic <file> [--dos1541 <file>] [--ntsc] [--tapes]';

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

// A line that saves on the tape or reads it, on a machine with a deck. In cycles: how long it may run, three minutes of
// the C64's time, since a file on tape takes about twenty seconds, and how long behind it the deck's key goes down, a
// second, so that the prompt shows. While it reads, the Commodore key is down, which ends the wait behind FOUND
// (ADR-1048). A line that reads is given up ten seconds behind the tape's last pulse (ADR-1059).
const TAPE_LINE = /\b(?:SAVE|LOAD|VERIFY)\b/;
const TAPE_LIMIT = 180_000_000;
const TAPE_END_LIMIT = 10_000_000;
const DECK_KEY_DELAY = 1_000_000;
const COMMODORE_KEY = 61;

/** The multiples of its pulses' lengths at which a tape is played, 0.7 to 1.4: below 1 it runs fast, above 1 slow. */
export const MULTIPLES = Array.from({ length: 15 }, (_, index) => (70 + 5 * index) / 100);

/** The options of a command line: { ntsc, tapes, files }, with a path for each ROM slot named. */
export function parseArguments(argv) {
  const options = { ntsc: false, tapes: false, files: {} };
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at];
    if (argument === '--ntsc' || argument === '--tapes') {
      options[argument.slice(2)] = true;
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

/** A machine with the ROMs of `roms` and the tape deck `deck`, if any, after a reset, once BASIC waits for a key. */
export function start(roms, { ntsc = false, disk = false, deck = null } = {}) {
  const { kernal, basic, chargen, drive } = roms;
  const m = new Machine({ kernal, basic, chargen, ntsc, ...(disk ? { drive, disk: diskImage() } : {}) });
  m.c64.deck = deck;
  m.reset();
  while (!screenRows(m.c64.ram).includes('READY.')) {
    if (m.c64.cycles > START_LIMIT) throw new Error('READY. never showed.');
    m.run(START_LOOK);
  }
  m.run(START_SETTLE);
  return m;
}

// Types a line and RETURN, and runs until BASIC waits for a key again. `running` is called once BASIC has taken the
// line, and `limit` bounds, in cycles, only the wait behind it for BASIC to come back. That wait throws at the limit,
// and also once `givenUp` returns true, and `play` catches it, so the line counts as one that didn't come back. The
// wait for BASIC to take the line keeps LINE_LIMIT, since no work on the tape has started then.
function enter(m, line, { limit = LINE_LIMIT, running = () => {}, givenUp = () => false } = {}) {
  const { ram } = m.c64;
  m.type(`${keys(line)}\r`);
  m.runUntil(() => ram[CURSOR_OFF] !== 0, LINE_LIMIT);
  running();
  m.runUntil(() => {
    if (givenUp()) throw new Error('The tape has run out.');
    return ram[CURSOR_OFF] === 0 && ram[CURSOR_REVERSED] === 0;
  }, limit);
}

// Types a line on a machine with a deck and presses the deck's keys for it: one that saves writes behind what the tape
// holds, and one that reads finds the tape wound back.
function enterWithDeck(m, line) {
  if (!TAPE_LINE.test(line)) {
    enter(m, line);
    return;
  }
  const { deck, keys: held } = m.c64;
  const saves = /\bSAVE\b/.test(line);
  if (!saves) deck.rewind();
  const running = () => {
    m.run(DECK_KEY_DELAY);
    if (saves) {
      deck.record();
    } else {
      deck.play();
      held.add(COMMODORE_KEY);
    }
  };
  let ranOut = null;
  const givenUp = () => {
    if (saves || deck.position < deck.tape.length) return false;
    ranOut ??= m.c64.cycles;
    return m.c64.cycles - ranOut > TAPE_END_LIMIT;
  };
  enter(m, line, { limit: TAPE_LIMIT, running, givenUp });
  deck.stop();
  held.delete(COMMODORE_KEY);
}

/**
 * The screens that a program leaves on a set of ROMs, one for each line it types. There are fewer when a line doesn't
 * come back to BASIC: why is told to nobody, because the test machine's error can name an address and an instruction of
 * the ROM. With `deck`, a tape deck, its lines save on its tape and read it.
 */
export function play(roms, program, { ntsc = false, deck = null } = {}) {
  const screens = [];
  const type = deck ? enterWithDeck : enter;
  try {
    const m = start(roms, { ntsc, disk: program.disk, deck });
    for (const line of program.lines ?? []) type(m, line);
    for (const line of program.typed) {
      type(m, `{clr}${line}`);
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

/** Whether a program came off the tape: the screen that the typed LIST left holds its lines, one to a row. */
export function loaded({ lines, typed }, screens) {
  const rows = screens[typed.indexOf('LIST')] ?? [];
  const at = rows.indexOf(lines[0]);
  return at >= 0 && lines.every((line, index) => rows[at + index] === line);
}

/**
 * Saves a program on tape with each set and loads each of the two tapes with both, each time on a machine that has just
 * started. Returns { program, found, tapes }. `found` is what `differences` gives, for the lines that save and then for
 * those typed behind each tape, with `tape`, the set that saved it. `tapes` holds { tape, ours, supplied } for each:
 * whether each set loaded it. A set that didn't come back from a line that saves has { tape } alone. For a program with
 * `atMultiples` lines, each tape that was saved also has `multiples`, a list of { multiple, ours, supplied }: whether
 * each set loaded the tape with those lines while each pulse was that multiple of its length, one of the option's.
 *
 * Then both sets read each tape of `made`, which are of TAPES in tools/roms-compare-tapes.mjs: the programs on the tape
 * that `ours` saved, laid out anew (ADR-1058). Such a tape has `made`, its name, where another has `tape`, in `found`
 * and in `tapes`, and { made } alone when the test machine's decoder doesn't find the programs on that tape. Nothing
 * of the tape that `supplied` saved goes into one.
 */
export function swap(ours, supplied, program, { ntsc = false, multiples = MULTIPLES, made = [] } = {}) {
  const { lines, saved, typed, atMultiples } = program;
  const save = (roms) => {
    const deck = new TapeDeck();
    return { screens: play(roms, { lines, typed: saved }, { ntsc, deck }), pulses: deck.tape };
  };
  const load = (roms, tape, text = typed) => play(roms, { typed: text }, { ntsc, deck: new TapeDeck({ tape }) });
  const loadAt = (multiple, pulses) => {
    const tape = pulses.map((pulse) => pulse * multiple);
    const loads = (roms) => loaded({ lines, typed: atMultiples }, load(roms, tape, atMultiples));
    return { multiple, ours: loads(ours), supplied: loads(supplied) };
  };
  const written = { ours: save(ours), supplied: save(supplied) };
  const found = differences(saved, written.ours.screens, written.supplied.screens);
  const tapes = [];
  // Has both sets read a tape, which `by` names with `tape` or `made`.
  const read = (pulses, by) => {
    const [a, b] = [load(ours, pulses), load(supplied, pulses)];
    found.push(...differences(typed, a, b).map((entry) => ({ ...entry, ...by })));
    const entry = { ...by, ours: loaded(program, a), supplied: loaded(program, b) };
    if (atMultiples && by.tape) entry.multiples = multiples.map((multiple) => loadAt(multiple, pulses));
    tapes.push(entry);
  };
  for (const [tape, { screens, pulses }] of Object.entries(written)) {
    if (screens.length < saved.length) tapes.push({ tape });
    else read(pulses, { tape });
  }
  const programs = made.length > 0 ? savedPrograms(written.ours.pulses, saved) : null;
  for (const { name, ...layout } of made) {
    if (programs) read(makeTape(programs, layout), { made: name });
    else tapes.push({ made: name });
  }
  return { program, found, tapes };
}

/**
 * Plays each program on both sets and returns { program, found } for each, and what `swap` gives for one on tape,
 * which also reads the tapes of `made`.
 */
export function compare(ours, supplied, { ntsc = false, programs = PROGRAMS, multiples = MULTIPLES, made = [] } = {}) {
  return programs.map((program) => (program.saved ? swap(ours, supplied, program, { ntsc, multiples, made }) : {
    program,
    found: differences(program.typed, play(ours, program, { ntsc }), play(supplied, program, { ntsc })),
  }));
}

const SETS = { ours: 'the C64 ROMs', supplied: 'the supplied ROMs' };
const STOPPED = {
  ours: 'The C64 ROMs did not come back to wait for a key.',
  supplied: 'The supplied ROMs did not come back to wait for a key.',
};

// The label of a tape in the report: the set that saved it, or the name it was made under.
const tapeLabel = ({ tape, made }) => (made ? `made ${made}:` : `saved by ${SETS[tape]}:`);

// Which set loaded each tape of `swap`, as lines of the report, lined up behind the longest label and a space.
function tapeLines(tapes) {
  const width = Math.max(...tapes.map((entry) => tapeLabel(entry).length)) + 1;
  return tapes.map((entry) => {
    const by = tapeLabel(entry).padEnd(width);
    if (entry.ours === undefined) return `  ${by}no tape`;
    const loads = Object.entries(SETS).map(([set, name]) => `${entry[set] ? '' : 'NOT '}loaded by ${name}`);
    return `  ${by}${loads.join(', ')}`;
  });
}

// The width of a set's name in the table below, which indents it by four.
const TABLE_NAME_WIDTH = Math.max(...Object.values(SETS).map((name) => name.length)) + 4;

// Which set loaded each tape of `swap` at which multiple of its pulses' lengths, as a table of the report with a column
// for each multiple. No lines when no tape has `multiples`.
function multiplesTable({ program, tapes }) {
  const played = tapes.filter(({ multiples }) => multiples);
  if (played.length === 0) return [];
  const row = (name, cells) => `${name.padEnd(TABLE_NAME_WIDTH)}${cells.map((cell) => cell.padStart(5)).join('')}`;
  const setRow = (set, multiples) => row(`    ${SETS[set]}`, multiples.map((entry) => (entry[set] ? 'yes' : 'NO')));
  return [
    '',
    `${program.name}, with each pulse at a multiple of its length`,
    row('  multiple', played[0].multiples.map(({ multiple }) => multiple.toFixed(2))),
    ...played.flatMap(({ tape, multiples }) => [
      `  the tape of ${SETS[tape]}, loaded by`,
      ...Object.keys(SETS).map((set) => setRow(set, multiples)),
    ]),
  ];
}

/** The report: each program that differs, its lines, both texts of each row that differs, and who loaded each tape. */
export function report(results, { ntsc = false, drive = false } = {}) {
  const lines = [
    `C64 ROMs beside supplied ROMs, on ${ntsc ? 'NTSC' : 'PAL'} test machines`,
    `The supplied machine's drive runs ${drive ? 'the supplied 1541 ROM' : "this repository's 1541 ROM"}.`,
  ];
  const differing = results.filter(({ found }) => found.length > 0);
  for (const { program, found } of differing) {
    lines.push('', program.name, ...(program.lines ?? []).map((line) => `    ${line}`));
    for (const { line, rows, stopped, tape, made } of found) {
      let from = '';
      if (made) from = ` (the tape made ${made})`;
      else if (tape) from = ` (the tape of ${SETS[tape]})`;
      lines.push(`  ${line}${from}`);
      if (stopped) lines.push(`    ${STOPPED[stopped]}`);
      for (const { row, ours, supplied } of rows ?? []) {
        lines.push(`    row ${String(row).padStart(2)}  C64 ROMs |${ours}`, `            supplied |${supplied}`);
      }
    }
  }
  for (const { program, tapes } of results.filter((result) => result.tapes)) {
    lines.push('', program.name, ...tapeLines(tapes), ...multiplesTable({ program, tapes }));
  }
  lines.push('', `${differing.length} of ${results.length} programs differ.`,
    'This report holds the lines typed, the text they left on the screen and which set loaded which tape at which',
    'multiple of its pulses, and nothing else of the supplied ROMs.',
    'How to share it: docs/designs/own-roms/comparison.md');
  return lines.join('\n');
}

/** Compares the ROMs that a command line names with this repository's and returns the report. */
export function run(argv) {
  const { ntsc, tapes, files } = parseArguments(argv);
  const ours = loadRoms('c64-roms');
  const supplied = { ...ours };
  for (const [slot, file] of Object.entries(files)) supplied[slot] = readRom(slot, file);
  try {
    start(supplied, { ntsc });
  } catch {
    throw new Error('The supplied ROMs did not come to READY. on the test machine: check that each option names the ' +
      'ROM it asks for, and that the KERNAL and BASIC are a pair.');
  }
  const results = compare(ours, supplied, { ntsc, made: tapes ? TAPES : [] });
  return report(results, { ntsc, drive: Boolean(files.drive) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(run(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
