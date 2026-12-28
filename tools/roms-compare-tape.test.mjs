// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the tape that tools/roms-compare.mjs swaps between two sets of ROMs (ADR-1052), with this repository's ROMs, as
// they are and with a few bytes changed: no test has or needs another maker's ROM (ADR-1028).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRoms } from './c64sim/machine.mjs';
import { label } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { PROGRAMS } from './roms-compare-programs.mjs';
import { TAPES } from './roms-compare-tapes.mjs';
import { compare, loaded, MULTIPLES, play, report, swap } from './roms-compare.mjs';
import { romTest } from './test-needs.mjs';

const SHORT = { name: 'a short one', lines: ['10 PRINT 1', '20 END'], saved: ['SAVE "X"'], typed: ['LOAD', 'LIST'] };
// The same, also loaded off its speed.
const OFF_SPEED = { ...SHORT, atMultiples: ['LOAD "X"', 'LIST'] };

const RTS = 0x60;
// An opcode the test machine's CPU refuses, with an error that names it and its address.
const REFUSED = 0x02;

// This repository's ROMs with `byte` as the first byte of the KERNAL's routine `name`.
function broken(name, byte) {
  const roms = loadRoms('c64-roms');
  const kernal = Uint8Array.from(roms.kernal);
  kernal[label(name) - 0xe000] = byte;
  return { ...roms, kernal };
}

test('a program is loaded when LIST shows its lines, one to a row, and nothing else counts', () => {
  const rows = ['LIST', '', '10 PRINT 1', '20 END', 'READY.'];
  assert.equal(loaded(SHORT, [[], rows]), true);
  assert.equal(loaded(SHORT, [rows, []]), false);
  assert.equal(loaded(SHORT, [[], ['LIST', '', 'READY.']]), false);
  assert.equal(loaded(SHORT, [[], ['LIST', '', '10 PRINT 1', 'READY.']]), false);
  assert.equal(loaded(SHORT, [[], ['LIST', '', '10 PRINT 7', '20 END', 'READY.']]), false);
  assert.equal(loaded(SHORT, [rows]), false);
});

test('the report says of each tape which set loaded it, also when no row differs', () => {
  const results = [
    { program: { name: 'one' }, found: [], tapes: [
      { tape: 'ours', ours: true, supplied: true }, { tape: 'supplied', ours: false, supplied: false },
    ] },
    { program: { name: 'two' }, found: [], tapes: [
      { tape: 'ours', ours: true, supplied: false }, { tape: 'supplied' },
    ] },
  ];
  assert.deepEqual(report(results).split('\n').slice(3, 11), [
    'one',
    '  saved by the C64 ROMs:      loaded by the C64 ROMs, loaded by the supplied ROMs',
    '  saved by the supplied ROMs: NOT loaded by the C64 ROMs, NOT loaded by the supplied ROMs',
    '',
    'two',
    '  saved by the C64 ROMs:      loaded by the C64 ROMs, NOT loaded by the supplied ROMs',
    '  saved by the supplied ROMs: no tape',
    '',
  ]);
});

test('a tape is played at 0.7 to 1.4 times its length in steps of 0.05', () => {
  assert.deepEqual(MULTIPLES, [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4]);
});

test('the report has a table of who loaded which tape at which multiple, without a tape that was not saved', () => {
  const multiples = [{ multiple: 0.7, ours: true, supplied: false }, { multiple: 1, ours: true, supplied: true }];
  const text = (tapes) => report([{ program: { name: 'one' }, found: [], tapes }]).split('\n').slice(6, -5);
  const [ours, supplied] = ['ours', 'supplied'].map((tape) => ({ tape, ours: true, supplied: true, multiples }));
  const rows = (name) => [
    `  the tape of ${name}, loaded by`, '    the C64 ROMs       yes  yes', '    the supplied ROMs   NO  yes',
  ];
  const head = ['', 'one, with each pulse at a multiple of its length', '  multiple            0.70 1.00'];
  assert.deepEqual(text([ours, supplied]), [...head, ...rows('the C64 ROMs'), ...rows('the supplied ROMs')]);
  assert.deepEqual(text([ours, { tape: 'supplied' }]), [...head, ...rows('the C64 ROMs')]);
  assert.deepEqual(text([{ tape: 'ours' }, { tape: 'supplied' }]), []);
});

for (const program of PROGRAMS.filter(({ saved }) => saved)) {
  romTest(`NTSC: ${program.name}: each tape loads on the C64 ROMs, which don't differ from themselves`, () => {
    const roms = loadRoms('c64-roms');
    const loads = { ours: true, supplied: true };
    const multiples = [0.7, 1.4];
    const tapes = ['ours', 'supplied'].map((tape) => (
      { tape, ...loads, multiples: multiples.map((multiple) => ({ multiple, ...loads })) }
    ));
    assert.deepEqual(swap(roms, roms, program, { ntsc: true, multiples }), { program, found: [], tapes });
  });

  romTest(`NTSC: ${program.name}: every line comes back on the C64 ROMs`, () => {
    const roms = loadRoms('c64-roms');
    const { lines, saved, typed } = program;
    const deck = new TapeDeck();
    assert.equal(play(roms, { lines, typed: saved }, { ntsc: true, deck }).length, saved.length);
    const screens = play(roms, { typed }, { ntsc: true, deck: new TapeDeck({ tape: deck.tape }) });
    assert.equal(screens.length, typed.length);
  });
}

romTest('a set whose LOAD reads nothing loads neither tape, and its rows name the tape', () => {
  const results = compare(loadRoms('c64-roms'), broken('load_tape', RTS), { programs: [SHORT] });
  assert.deepEqual(results[0].tapes, [
    { tape: 'ours', ours: true, supplied: false }, { tape: 'supplied', ours: true, supplied: false },
  ]);
  const text = report(results).split('\n');
  assert.deepEqual(text.filter((line) => line.startsWith('  L')), [
    '  LOAD (the tape of the C64 ROMs)', '  LIST (the tape of the C64 ROMs)',
    '  LOAD (the tape of the supplied ROMs)', '  LIST (the tape of the supplied ROMs)',
  ]);
  assert.ok(text.includes('  saved by the C64 ROMs:      loaded by the C64 ROMs, NOT loaded by the supplied ROMs'));
  assert.ok(text.includes('1 of 1 programs differ.'));
});

// At 0.4 times its length a short pulse ends before the reader is back at its wait (ADR-1054).
romTest('each tape is played to each set at each multiple, and the loads that fail are told apart', () => {
  const options = { multiples: [0.4, 1] };
  const { found, tapes } = swap(loadRoms('c64-roms'), broken('load_tape', RTS), OFF_SPEED, options);
  const multiples = [{ multiple: 0.4, ours: false, supplied: false }, { multiple: 1, ours: true, supplied: false }];
  assert.deepEqual(tapes, ['ours', 'supplied'].map((tape) => ({ tape, ours: true, supplied: false, multiples })));
  assert.deepEqual(found.map(({ line }) => line), ['LOAD', 'LIST', 'LOAD', 'LIST']);
});

romTest('a line that reads is given up ten seconds behind the last pulse of the tape', () => {
  class Counted extends TapeDeck {
    cycles = 0;

    run(cycles, ...lines) {
      if (this.position === this.tape.length) this.cycles += cycles;
      return super.run(cycles, ...lines);
    }
  }
  const deck = new Counted({ tape: [400, 400] });
  assert.deepEqual(play(loadRoms('c64-roms'), { typed: ['LOAD'] }, { deck }), []);
  assert.ok(deck.cycles > 10_000_000 && deck.cycles < 10_001_000, `${deck.cycles} cycles`);
});

romTest('a set that stops in its SAVE has no tape, and the report names no instruction or address', () => {
  const results = compare(loadRoms('c64-roms'), broken('tape_save', REFUSED), { programs: [SHORT] });
  assert.deepEqual(results[0].found, [{ line: 'SAVE "X"', stopped: 'supplied' }]);
  assert.deepEqual(results[0].tapes, [{ tape: 'ours', ours: true, supplied: true }, { tape: 'supplied' }]);
  const text = report(results);
  assert.match(text, /The supplied ROMs did not come back to wait for a key\./);
  assert.match(text, /^ {2}saved by the supplied ROMs: no tape$/m);
  assert.doesNotMatch(text, /opcode|\$02|\$E/i);
});

test('the report names a made tape where a line differs and where it says who loaded it', () => {
  const results = [{ program: { name: 'one' }, found: [{ line: 'LOAD', stopped: 'supplied', made: 'as told' }], tapes: [
    { tape: 'ours', ours: true, supplied: true }, { made: 'as told', ours: true, supplied: false }, { made: 'anew' },
  ] }];
  assert.deepEqual(report(results).split('\n').slice(3, 11), [
    'one',
    '  LOAD (the tape made as told)',
    '    The supplied ROMs did not come back to wait for a key.',
    '',
    'one',
    '  saved by the C64 ROMs: loaded by the C64 ROMs, loaded by the supplied ROMs',
    '  made as told:          loaded by the C64 ROMs, NOT loaded by the supplied ROMs',
    '  made anew:             no tape',
  ]);
});

romTest('both sets read each made tape, and a set whose LOAD reads nothing loads none', () => {
  const made = TAPES.slice(0, 2);
  const results = compare(loadRoms('c64-roms'), broken('load_tape', RTS), { programs: [SHORT], made });
  assert.deepEqual(results[0].tapes.slice(2), made.map(({ name }) => ({ made: name, ours: true, supplied: false })));
  const text = report(results).split('\n');
  assert.ok(text.includes(`  LOAD (the tape made ${made[0].name})`));
  assert.ok(text.includes(`  made ${made[1].name}: loaded by the C64 ROMs, NOT loaded by the supplied ROMs`));
});

romTest('no tape is made when the C64 ROMs saved none', () => {
  const [{ name }] = TAPES;
  const results = compare(broken('tape_save', REFUSED), loadRoms('c64-roms'), { programs: [SHORT], made: TAPES });
  assert.deepEqual(results[0].tapes.slice(2), TAPES.map((tape) => ({ made: tape.name })));
  assert.match(report(results), new RegExp(`^  made ${name}: +no tape$`, 'm'));
});
