// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the tapes that tools/roms-compare.mjs makes with --tapes (ADR-1058): their layouts, read back with the test
// machine's decoder, and that this repository's ROMs read each one. No test has or needs another maker's ROM
// (ADR-1028).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertCounted } from './annex-figures.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { QUIET, decodeTape, pulseType } from './c64sim/tape-format.mjs';
import { PROGRAMS } from './roms-compare-programs.mjs';
import { TAPES, makeTape, savedPrograms } from './roms-compare-tapes.mjs';
import { loaded, play } from './roms-compare.mjs';
import { romTest } from './test-needs.mjs';

// What each tape's name promises: the short pulses behind a first and a second copy's long one, the cycles of silence
// before a header's block, a program's and the end-of-tape block, a short, a medium and a long pulse's cycles, and,
// where it isn't 27,136, the count of short pulses before the end-of-tape block. The counts are those of ADR-1023's
// table of the published descriptions, where SID Preservation's 79 and 78 follow the marker's own short pulse and the
// C64-Wiki's 2 seconds are 6,656, SAVE's silence is ADR-1056's, and SID Preservation's silences and the lengths are the
// ones tools/roms-compare-tapes.mjs cites.
const SAVE_SILENCES = [QUIET, QUIET, QUIET];
const LAYOUTS = {
  'as SAVE lays it out': [80, 80, SAVE_SILENCES, [360, 524, 688]],
  'with the lengths SAVE writes most': [80, 80, SAVE_SILENCES, [390, 532, 688]],
  'with a pulse fewer behind a block': [80, 79, SAVE_SILENCES, [360, 524, 688]],
  'without a silence before a block': [80, 80, [0, 0, 0], [360, 524, 688]],
  'with pulses of 384, 528 and 688': [80, 80, SAVE_SILENCES, [384, 528, 688]],
  'as SID Preservation gives it': [80, 79, [0, 400_000, 340_000], [384, 528, 688]],
  'as the C64-Wiki gives it': [60, 60, [0, 0, 0], [360, 524, 688], 6656],
};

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
    const [between, behind, [header, program, last], lengths, end = 27136] = LAYOUTS[tape.name];
    const pulses = makeTape(TWO, tape);
    // The tape's blocks, each with the silence before it, its short pulses and its payload's bytes.
    const blocks = [
      [header, 27136, 192], [program, 6656, 60], [header, 27136, 192], [program, 6656, 300], [last, end, 192],
    ];
    // A silence stands in the last pulse of the block before it, a short one, and is a pulse of its own before the
    // first block. No other pulse is longer than a long one.
    const silences = [];
    let at = 0;
    for (const [silence, leader, bytes] of blocks) {
      if (silence > 0 && at === 0) {
        silences.push([0, silence]);
        at = 1;
      } else if (silence > 0) silences.push([at - 1, lengths[0] + silence]);
      at += leader + 2 * ((9 + bytes + 1) * 20 + 1) + between + behind;
    }
    assert.equal(pulses.length, at, tape.name);
    const long = [...pulses.entries()].filter(([, cycles]) => cycles > lengths[2]);
    assert.deepEqual(long, silences, tape.name);
    const heard = pulses.filter((cycles) => cycles <= lengths[2]);
    assert.deepEqual([...new Set(heard)].sort((a, b) => a - b), lengths, tape.name);
    // The pulses behind the block before count with a block's own short ones unless a silence stands between.
    const leaders = blocks.map(([silence, leader], index) => leader + (index > 0 && silence === 0 ? behind : 0));
    const copies = decodeTape(pulses);
    assert.deepEqual(copies.map(({ leader }) => leader), leaders.flatMap((leader) => [leader, between]), tape.name);
    assert.ok(copies.every(({ checksum, parity, ended }) => checksum && parity === 0 && ended), tape.name);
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

// The deck keeps no time before the first edge of a recording (docs/designs/own-roms/simulator.md, "The tape deck"), so
// the silence before a header is on no tape that a SAVE wrote there.
romTest('the tape as SAVE lays it out has the pulses of one that SAVE wrote, and a silence before each header', () => {
  const saved = savedTape(swapped);
  const made = savedPrograms(saved, swapped.saved).flatMap((program) => {
    const [silence, ...pulses] = makeTape([program], TAPES[0]);
    assert.equal(silence, QUIET);
    return pulses;
  });
  const kinds = (pulses) => pulses.map((cycles) => (cycles >= QUIET ? '_' : pulseType(cycles))).join('');
  // Not assert.equal, whose message would hold both tapes.
  assert.ok(kinds(made) === kinds(saved));
});

romTest('counted cycles: the lengths SAVE writes most are those of the tape that is named for them', () => {
  const counts = { S: new Map(), M: new Map(), L: new Map() };
  for (const cycles of savedTape(swapped)) {
    const lengths = counts[pulseType(cycles)];
    lengths.set(cycles, (lengths.get(cycles) ?? 0) + 1);
  }
  const most = Object.values(counts).map((lengths) => [...lengths].sort((a, b) => b[1] - a[1])[0][0]);
  assert.deepEqual(most, LAYOUTS['with the lengths SAVE writes most'][3]);
  // The table of the made tapes in docs/designs/own-roms/comparison.md names the same three.
  assertCounted(['comparison.md', 'The first, with pulses of #, # and # cycles', most]);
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
