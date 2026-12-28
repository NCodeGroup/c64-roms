// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/roms-compare.mjs with this repository's ROMs, as they are and with a few bytes changed, and with bytes
// that the tests make up: no test has or needs another maker's ROM (ADR-1028). tools/roms-compare-tape.test.mjs tests
// the programs on tape, but for the one run of every program that the command makes here.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadRoms } from './c64sim/machine.mjs';
import { PROGRAMS } from './roms-compare-programs.mjs';
import {
  compare, differences, keys, MULTIPLES, parseArguments, play, readRom, report, run, screenRows,
} from './roms-compare.mjs';
import { romTest } from './test-needs.mjs';

const TOOL = join(import.meta.dirname, 'roms-compare.mjs');

const named = (name) => PROGRAMS.find((program) => program.name === name);

// A copy of `rom` whose text `from`, which it holds once, is `to`.
function changed(rom, from, to) {
  const at = Buffer.from(rom).indexOf(from, 0, 'latin1');
  assert.ok(at >= 0, from);
  const copy = Uint8Array.from(rom);
  copy.set(Buffer.from(to, 'latin1'), at);
  return copy;
}

// Calls `use` with a new folder outside the repository, and removes the folder.
function inFolder(use) {
  const folder = mkdtempSync(join(tmpdir(), 'roms-compare-'));
  try {
    return use(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('a command line names the KERNAL and BASIC, and may name the 1541 ROM, NTSC and the made tapes', () => {
  assert.deepEqual(
    parseArguments(['--kernal', 'k', '--basic', 'b']),
    { ntsc: false, tapes: false, files: { kernal: 'k', basic: 'b' } },
  );
  assert.deepEqual(
    parseArguments(['--ntsc', '--dos1541', 'd', '--basic', 'b', '--kernal', 'k']),
    { ntsc: true, tapes: false, files: { drive: 'd', basic: 'b', kernal: 'k' } },
  );
  assert.deepEqual(
    parseArguments(['--kernal', 'k', '--tapes', '--basic', 'b']),
    { ntsc: false, tapes: true, files: { kernal: 'k', basic: 'b' } },
  );
});

test('a command line that lacks a file or holds something else is refused', () => {
  assert.throws(() => parseArguments(['--kernal', 'k']), /--kernal and --basic are both needed/);
  assert.throws(() => parseArguments(['--basic']), /--basic needs a file/);
  assert.throws(() => parseArguments(['kernal.rom']), /"kernal\.rom" is no option/);
});

test('a ROM file of another size, or inside the repository, is refused and nothing of it is named', () => {
  inFolder((folder) => {
    const file = join(folder, 'k.bin');
    writeFileSync(file, new Uint8Array(8191).fill(0xa5));
    assert.throws(() => readRom('kernal', file), (error) => {
      assert.match(error.message, /^--kernal takes a file of 8192 bytes, and .* isn't one\.$/);
      assert.doesNotMatch(error.message.replace(file, ''), /8191|A5|165/i);
      return true;
    });
    const root = join(folder, 'repository');
    mkdirSync(root);
    const inside = join(root, 'b.bin');
    writeFileSync(inside, new Uint8Array(8192));
    assert.throws(() => readRom('basic', inside, root), /is inside this repository/);
    assert.equal(readRom('basic', inside).length, 8192);
  });
});

test('a key in braces becomes its code, and an unknown one is refused', () => {
  assert.equal(keys('{clr}PRINT {pi}{return}A'), '\x93PRINT \xff\rA');
  assert.throws(() => keys('{f1}'), /\{f1\} is no key/);
});

test('the rows show text, signs that ASCII lacks and reversed characters', () => {
  const ram = new Uint8Array(0x800).fill(0x20);
  ram.set([0, 1, 26, 27, 29, 30, 28, 0x31, 0x5e, 0x81, 0xa0, 2], 0x0400);
  ram.fill(0xa0, 0x0428, 0x0450);
  const rows = screenRows(ram);
  assert.equal(rows.length, 25);
  assert.equal(rows[0], '@AZ[]^{$1C}1{$5E}{rvon}A {rvof}B');
  assert.equal(rows[1], `{rvon}${' '.repeat(40)}{rvof}`);
  assert.equal(rows[2], '');
});

test('a row that differs is named by its number, and nothing follows a line that did not come back', () => {
  const [a, b] = [['1', '2'], ['1', 'X']];
  assert.deepEqual(
    differences(['P', 'Q'], [a, a], [a, b]),
    [{ line: 'Q', rows: [{ row: 2, ours: '2', supplied: 'X' }] }],
  );
  assert.deepEqual(differences(['P', 'Q', 'R'], [a, a, a], [a]), [{ line: 'Q', stopped: 'supplied' }]);
  assert.deepEqual(differences(['P', 'Q'], [a], [a, a]), [{ line: 'Q', stopped: 'ours' }]);
  assert.deepEqual(differences(['P', 'Q'], [a], [a]), []);
});

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  romTest(`${name}: every line comes back on the C64 ROMs, which don't differ from themselves`, () => {
    const roms = loadRoms('c64-roms');
    for (const program of PROGRAMS.filter(({ saved }) => !saved)) {
      const screens = play(roms, program, { ntsc });
      assert.equal(screens.length, program.typed.length, program.name);
      assert.deepEqual(differences(program.typed, screens, play(roms, program, { ntsc })), [], program.name);
    }
  });
}

romTest('a program is typed, run and answered, and its screen read', () => {
  const [screen] = play(loadRoms('c64-roms'), { lines: ['10 INPUT A', '20 PRINT A*2'], typed: ['RUN{return}21'] });
  assert.deepEqual(screen.filter((row) => row !== ''), ['RUN', '? 21', ' 42', 'READY.']);
});

romTest('a changed message shows in the report with both texts', () => {
  const ours = loadRoms('c64-roms');
  const supplied = { ...ours, basic: changed(ours.basic, 'SYNTA', 'SINTA') };
  const program = { name: 'a mistake', lines: ['10 PRINT 1'], typed: ['PRINT 1', 'HELLO'] };
  const text = report(compare(ours, supplied, { programs: [program, named('loops')] }));
  assert.deepEqual(text.split('\n'), [
    'C64 ROMs beside supplied ROMs, on PAL test machines',
    "The supplied machine's drive runs this repository's 1541 ROM.",
    '',
    'a mistake',
    '    10 PRINT 1',
    '  HELLO',
    '    row  3  C64 ROMs |?SYNTAX  ERROR',
    '            supplied |?SINTAX  ERROR',
    '',
    '1 of 2 programs differ.',
    'This report holds the lines typed, the text they left on the screen and which set loaded which tape at which',
    'multiple of its pulses, and nothing else of the supplied ROMs.',
    'How to share it: docs/designs/own-roms/comparison.md',
  ]);
});

romTest('the supplied 1541 ROM runs in the drive', () => {
  const ours = loadRoms('c64-roms');
  const supplied = { ...ours, drive: changed(ours.drive, 'FILE NOT F', 'FILE NOT B') };
  const [{ found }] = compare(ours, supplied, { programs: [named('files read from a disk')] });
  assert.deepEqual(found.map(({ line, rows }) => [line, rows.length]), [['RUN', 1]]);
  assert.match(found[0].rows[0].supplied, /FILE NOT BOUND/);
});

// SIN is at $E26B (docs/designs/own-roms/addresses.md), and $02 is an opcode the test machine's CPU refuses with an
// error that names both, which is something of the ROM.
romTest('a supplied ROM that stops the machine is reported without the instruction or its address', () => {
  const ours = loadRoms('c64-roms');
  const kernal = Uint8Array.from(ours.kernal);
  kernal[0xe26b - 0xe000] = 0x02;
  const results = compare(ours, { ...ours, kernal }, { programs: [named('functions of numbers')] });
  assert.deepEqual(results[0].found, [{ line: named('functions of numbers').typed[0], stopped: 'supplied' }]);
  const text = report(results);
  assert.match(text, /The supplied ROMs did not come back to wait for a key\./);
  assert.doesNotMatch(text, /opcode|E26B|\$02/i);
});

romTest('the command reads the files, prints its report and writes nothing', () => {
  const ours = loadRoms('c64-roms');
  inFolder((folder) => {
    const [kernal, basic] = [join(folder, 'k.bin'), join(folder, 'b.bin')];
    writeFileSync(kernal, ours.kernal);
    writeFileSync(basic, ours.basic);
    const result = spawnSync(process.execPath, [TOOL, '--kernal', kernal, '--basic', basic], {
      cwd: folder, encoding: 'utf8',
    });
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    assert.match(result.stdout, new RegExp(`^0 of ${PROGRAMS.length} programs differ\\.$`, 'm'));
    const tapes = result.stdout.split('\n').filter((line) => line.startsWith('  saved by '));
    assert.equal(tapes.length, 2 * PROGRAMS.filter(({ saved }) => saved).length);
    for (const line of tapes) assert.match(line, / loaded by the C64 ROMs, loaded by the supplied ROMs$/);
    const table = result.stdout.split('\n').filter((line) => /^ {4}the (?:C64|supplied) ROMs /.test(line));
    assert.equal(table.length, 4 * PROGRAMS.filter(({ atMultiples }) => atMultiples).length);
    for (const line of table) assert.equal(line.slice(21), '  yes'.repeat(MULTIPLES.length));
    assert.deepEqual(readdirSync(folder).sort(), ['b.bin', 'k.bin']);
  });
});

romTest('ROMs that never reach READY. are refused without saying where they stopped', () => {
  inFolder((folder) => {
    // A KERNAL whose reset vector leads to $E000 and whose every other byte is an opcode the CPU refuses.
    const kernal = new Uint8Array(8192).fill(0x02);
    kernal.set([0x00, 0xe0], 0x1ffc);
    const files = [join(folder, 'k.bin'), join(folder, 'b.bin')];
    writeFileSync(files[0], kernal);
    writeFileSync(files[1], new Uint8Array(8192));
    assert.throws(() => run(['--kernal', files[0], '--basic', files[1]]), (error) => {
      assert.match(error.message, /^The supplied ROMs did not come to READY\. on the test machine/);
      assert.doesNotMatch(error.message, /opcode|E000|\$02/i);
      assert.equal(error.cause, undefined);
      return true;
    });
  });
});
