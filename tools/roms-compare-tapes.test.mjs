// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the tapes that tools/roms-compare.mjs makes with --tapes (ADR-1055): their layouts, read back with the test
// machine's decoder, and that this repository's ROMs read each one. No test has or needs another maker's ROM
// (ADR-1028).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRoms } from './c64sim/machine.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { decodeTape, pulseType } from './c64sim/tape-format.mjs';
import { PROGRAMS } from './roms-compare-programs.mjs';
import { TAPES, makeTape, savedPrograms } from './roms-compare-tapes.mjs';
import { loaded, play } from './roms-compare.mjs';
import { romTest } from './test-needs.mjs';

// What each tape's name promises: the short pulses behind a first and a second copy's long one, whether a silence
// stands before each block of a file but its first, a short, a medium and a long pulse's cycles, and, where it isn't
// 27,136, the count of short pulses before the end-of-tape block. The counts are those of ADR-1023's table of the
// published descriptions, where SID Preservation's 79 and 78 follow the marker's own short pulse and the C64-Wiki's 2
// seconds are 6,656, and the silence and the lengths are the ones tools/roms-compare-tapes.mjs cites.
const LAYOUTS = {
  'as SAVE lays it out': [80, 80, false, [360, 524, 688]],
  'with the lengths SAVE writes most': [80, 80, false, [364, 518, 688]],
  'with a pulse fewer behind a block': [80, 79, false, [360, 524, 688]],
  'with a silence before a block': [80, 80, true, [360, 524, 688]],
  'with pulses of 384, 528 and 688': [80, 80, false, [384, 528, 688]],
  'as SID Preservation gives it': [80, 79, true, [384, 528, 688]],
  'as the C64-Wiki gives it': [60, 60, false, [360, 524, 688], 6656],
};
const SILENCE = 400_000;

// Two programs as `savedPrograms` gives them: the second has the end-of-tape block behind it.
const TWO = [
  { type: 1, start: 0x0801, end: 0x083d, name: 'ONE', bytes: Uint8Array.from({ length: 60 }, (_, at) => at) },
  { type: 3, start: 0xc000, end: 0xc12c, name: 'TWO', bytes: Uint8Array.from({ length: 300 }, (_, at) => at & 255) },
].map((program, index) => ({ ...program, endOfTape: index === 1 }));
const TWO_SAVED = ['SAVE "ONE"', 'SAVE "TWO",1,3'];

const swapped = PROGRAMS.find(({ saved }) => saved);

// The tape that this repository's SAVE writes for a program's `saved` lines, on an NTSC machine.
function savedTape({ lines, saved }) {
  const deck = new TapeDeck();
  assert.equal(play(loadRoms('c64-roms'), { lines, typed: saved }, { ntsc: true, deck }).length, saved.length);
  return deck.tape;
}

test('each tape is laid out as its name says, and the decoder reads its programs back', () => {
  assert.deepEqual(TAPES.map(({ name }) => name), Object.keys(LAYOUTS));
  for (const tape of TAPES) {
    const [between, behind, silent, lengths, end = 27136] = LAYOUTS[tape.name];
    const pulses = makeTape(TWO, tape);
    assert.deepEqual([...new Set(pulses)].sort((a, b) => a - b), silent ? [...lengths, SILENCE] : lengths, tape.name);
    // A header's block, a program's and the end-of-tape block begin with 27,136, 6,656 and `end` short pulses, and
    // the pulses behind the block before count with them unless a silence stands between.
    const before = silent ? 0 : behind;
    const leaders = [27136, 6656 + before, 27136 + behind, 6656 + before, end + before];
    const copies = decodeTape(pulses);
    assert.deepEqual(copies.map(({ leader }) => leader), leaders.flatMap((leader) => [leader, between]), tape.name);
    assert.ok(copies.every(({ checksum, parity, ended }) => checksum && parity === 0 && ended), tape.name);
    assert.equal(pulses.filter((cycles) => cycles === SILENCE).length, silent ? 3 : 0, tape.name);
    assert.deepEqual(pulses.slice(-behind - 1).map(pulseType).join(''), `L${'S'.repeat(behind)}`, tape.name);
    assert.deepEqual(savedPrograms(pulses, TWO_SAVED), TWO, tape.name);
  }
});

test('a tape that lacks a whole program for a saved line gives no programs', () => {
  const pulses = makeTape(TWO, TAPES[0]);
  assert.equal(savedPrograms(pulses, [...TWO_SAVED, 'SAVE "THREE"']), null);
  assert.equal(savedPrograms(pulses.slice(0, 80000), TWO_SAVED), null);
  assert.equal(savedPrograms([], TWO_SAVED), null);
});

romTest('the lengths SAVE writes most are those of the tape that is named for them', () => {
  const counts = { S: new Map(), M: new Map(), L: new Map() };
  for (const cycles of savedTape(swapped)) {
    const lengths = counts[pulseType(cycles)];
    lengths.set(cycles, (lengths.get(cycles) ?? 0) + 1);
  }
  const most = Object.values(counts).map((lengths) => [...lengths].sort((a, b) => b[1] - a[1])[0][0]);
  assert.deepEqual(most, LAYOUTS['with the lengths SAVE writes most'][3]);
});

// What a C64 shows is published: FOUND for each program a search passes, VERIFYING and OK for the one it compares, and
// ?DEVICE NOT PRESENT ERROR at an end-of-tape block (docs/designs/own-roms/kernal.md, "The Tape", and ADR-1048).
for (const ntsc of [false, true]) {
  romTest(`${ntsc ? 'NTSC' : 'PAL'}: the C64 ROMs read every tape that is made of what SAVE wrote`, () => {
    const roms = loadRoms('c64-roms');
    const programs = savedPrograms(savedTape(swapped), swapped.saved);
    assert.deepEqual(programs.map(({ name, type, endOfTape }) => [name, type, endOfTape]),
      [['FIRST', 1, false], ['SECOND', 3, true]]);
    for (const { name, ...layout } of TAPES) {
      const deck = new TapeDeck({ tape: makeTape(programs, layout) });
      const screens = play(roms, { typed: swapped.typed }, { ntsc, deck });
      assert.equal(screens.length, swapped.typed.length, name);
      assert.ok(loaded(swapped, screens), name);
      const shown = (line) => screens[swapped.typed.indexOf(line)].filter((row) => row !== '').slice(3);
      assert.deepEqual(shown('VERIFY "SECOND"'),
        ['SEARCHING FOR SECOND', 'FOUND FIRST', 'FOUND SECOND', 'VERIFYING', 'OK', 'READY.'], name);
      assert.deepEqual(shown('LOAD "THIRD"'),
        ['SEARCHING FOR THIRD', 'FOUND FIRST', 'FOUND SECOND', '?DEVICE NOT PRESENT  ERROR', 'READY.'], name);
    }
  });
}
