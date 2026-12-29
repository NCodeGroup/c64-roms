// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The tapes that tools/roms-compare.mjs makes for both sets of ROMs to read when it is run with --tapes (ADR-1058):
// the programs that this repository's SAVE wrote, laid out anew by the test machine's encoder, once as each published
// description of the Datassette format has a tape and once for each thing in which those descriptions differ. Every
// number here is the repository's or a published one, so a report may name a tape. Which of them a supplied KERNAL
// reads is a lead to what its reader needs of a tape, and no source (docs/designs/own-roms/comparison.md).

import {
  BLOCK_LEADER, LEADER, LONG, MEDIUM, QUIET, SHORT, decodePrograms, encodeBlock, tapeHeader,
} from './c64sim/tape-format.mjs';

// The silences before a header's block, a program's and the end-of-tape block, in cycles, 0 for none. SAVE writes one
// of QUIET cycles before each (ADR-1056). SID Preservation, "Tape Format",
// <https://sidpreservation.6581.org/tape-format/>, has one of roughly 0.4 seconds between a header and its program and
// one of around 0.34 before an end-of-tape header, and none before another header.
const SAVE_SILENCES = [QUIET, QUIET, QUIET];
const SID_SILENCES = [0, 400_000, 340_000];
const NO_SILENCES = [0, 0, 0];

// A short, a medium and a long pulse as that page's TAP values $30, $42 and $56 give them, at eight cycles to a value
// (Peter Schepers, "TAP", <https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT>).
const TAP_LENGTHS = { [SHORT]: 384, [MEDIUM]: 528, [LONG]: 688 };

// The length this repository's SAVE writes most often for each of the three, which a test counts on a tape of its.
const SAVE_LENGTHS = { [SHORT]: 390, [MEDIUM]: 532, [LONG]: 688 };

/**
 * The tapes, each { name, between, behind, silences, lengths, endLeader }: `between` short pulses follow the long one
 * behind a block's first copy and `behind` those behind its second, `silences` is as above, `lengths` gives a pulse of
 * the encoder's another length, and `endLeader`, where a tape has one, is the count of short pulses before its
 * end-of-tape block, LEADER where it has none. `name` follows "made" in a report. The counts of short pulses are those
 * of the table in ADR-1023, which cites each description: the first tape's, 80 behind each copy, are SAVE's and Simon's
 * guide's, 79 behind a second copy is SID Preservation's, and 60 behind each copy, with 2 seconds of leader before the
 * end-of-tape block, are the C64-Wiki's, <https://www.c64-wiki.com/wiki/Datassette_Encoding>, which names no silence.
 */
export const TAPES = [
  { name: 'as SAVE lays it out', between: 80, behind: 80, silences: SAVE_SILENCES, lengths: {} },
  {
    name: 'with the lengths SAVE writes most',
    between: 80,
    behind: 80,
    silences: SAVE_SILENCES,
    lengths: SAVE_LENGTHS,
  },
  { name: 'with a pulse fewer behind a block', between: 80, behind: 79, silences: SAVE_SILENCES, lengths: {} },
  { name: 'without a silence before a block', between: 80, behind: 80, silences: NO_SILENCES, lengths: {} },
  { name: 'with pulses of 384, 528 and 688', between: 80, behind: 80, silences: SAVE_SILENCES, lengths: TAP_LENGTHS },
  { name: 'as SID Preservation gives it', between: 80, behind: 79, silences: SID_SILENCES, lengths: TAP_LENGTHS },
  {
    name: 'as the C64-Wiki gives it',
    between: 60,
    behind: 60,
    silences: NO_SILENCES,
    lengths: {},
    endLeader: BLOCK_LEADER,
  },
];

/**
 * The programs on a tape that SAVE wrote, one for each line of `saved`, as { type, start, name, bytes, endOfTape }:
 * `endOfTape` says that the line's secondary address, 2 or 3, also wrote the end-of-tape block. Null when the test
 * machine's decoder doesn't find one whole program for each line.
 */
export function savedPrograms(pulses, saved) {
  const programs = decodePrograms(pulses);
  if (programs.length !== saved.length || programs.some(({ bytes }) => bytes === null)) return null;
  return programs.map((program, index) => ({ ...program, endOfTape: /,1,[23]$/.test(saved[index]) }));
}

/**
 * The pulses of a tape that holds `programs`, which `savedPrograms` gives, in the layout of one of TAPES. A pulse runs
 * to the next edge, so a silence lengthens the last pulse of the block before it, as on a tape of SAVE's, and the one
 * before the tape's first block is a pulse of its own.
 */
export function makeTape(programs, { between, behind, silences, lengths, endLeader = LEADER }) {
  let pulses = [];
  for (const { type, start, name, bytes, endOfTape } of programs) {
    const blocks = [[tapeHeader({ type, start, end: start + bytes.length, name }), LEADER], [bytes, BLOCK_LEADER]];
    if (endOfTape) blocks.push([tapeHeader({ type: 5 }), endLeader]);
    for (const [index, [payload, leader]] of blocks.entries()) {
      if (silences[index] > 0) pulses.push((pulses.pop() ?? 0) + silences[index]);
      const block = encodeBlock(payload, { leader, gap: between }).map((cycles) => lengths[cycles] ?? cycles);
      pulses = pulses.concat(block.slice(0, block.length - (between - behind)));
    }
  }
  return pulses;
}
