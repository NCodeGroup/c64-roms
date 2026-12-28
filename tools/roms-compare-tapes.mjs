// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The tapes that tools/roms-compare.mjs makes for both sets of ROMs to read when it is run with --tapes (ADR-1056):
// the programs that this repository's SAVE wrote, laid out anew by the test machine's encoder, once as each published
// description of the Datassette format has a tape and once for each thing in which those descriptions differ. Every
// number here is the repository's or a published one, so a report may name a tape. Which of them a supplied KERNAL
// reads is a lead to what its reader needs of a tape, and no source (docs/designs/own-roms/comparison.md).

import {
  BLOCK_LEADER, LEADER, LONG, MEDIUM, SHORT, decodePrograms, encodeBlock, tapeHeader,
} from './c64sim/tape-format.mjs';

// One pulse without an edge, in cycles: the silence of roughly 0.4 seconds that SID Preservation, "Tape Format",
// <https://sidpreservation.6581.org/tape-format/>, has between a header and its program.
const SILENCE = 400_000;

// A short, a medium and a long pulse as that page's TAP values $30, $42 and $56 give them, at eight cycles to a value
// (Peter Schepers, "TAP", <https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT>).
const TAP_LENGTHS = { [SHORT]: 384, [MEDIUM]: 528, [LONG]: 688 };

// The length this repository's SAVE writes most often for each of the three, which a test counts on a tape of its.
const SAVE_LENGTHS = { [SHORT]: 364, [MEDIUM]: 518, [LONG]: 688 };

/**
 * The tapes, each { name, between, behind, silence, lengths, endLeader }: `between` short pulses follow the long one
 * behind a block's first copy and `behind` those behind its second, `silence` is the length of one pulse before each
 * block of a file but its first, 0 for none, `lengths` gives a pulse of the encoder's another length, and `endLeader`,
 * where a tape has one, is the count of short pulses before its end-of-tape block, LEADER where it has none. `name`
 * follows "made" in a report. The counts of short pulses are those of the table in ADR-1023, which cites each
 * description: the first tape's, 80 behind each copy, are SAVE's and Simon's guide's, 79 behind a second copy is SID
 * Preservation's, and 60 behind each copy, with 2 seconds of leader before the end-of-tape block, are the C64-Wiki's,
 * <https://www.c64-wiki.com/wiki/Datassette_Encoding>.
 */
export const TAPES = [
  { name: 'as SAVE lays it out', between: 80, behind: 80, silence: 0, lengths: {} },
  { name: 'with the lengths SAVE writes most', between: 80, behind: 80, silence: 0, lengths: SAVE_LENGTHS },
  { name: 'with a pulse fewer behind a block', between: 80, behind: 79, silence: 0, lengths: {} },
  { name: 'with a silence before a block', between: 80, behind: 80, silence: SILENCE, lengths: {} },
  { name: 'with pulses of 384, 528 and 688', between: 80, behind: 80, silence: 0, lengths: TAP_LENGTHS },
  { name: 'as SID Preservation gives it', between: 80, behind: 79, silence: SILENCE, lengths: TAP_LENGTHS },
  { name: 'as the C64-Wiki gives it', between: 60, behind: 60, silence: 0, lengths: {}, endLeader: BLOCK_LEADER },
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

/** The pulses of a tape that holds `programs`, which `savedPrograms` gives, in the layout of one of TAPES. */
export function makeTape(programs, { between, behind, silence, lengths, endLeader = LEADER }) {
  let pulses = [];
  for (const { type, start, name, bytes, endOfTape } of programs) {
    const blocks = [[tapeHeader({ type, start, end: start + bytes.length, name }), LEADER], [bytes, BLOCK_LEADER]];
    if (endOfTape) blocks.push([tapeHeader({ type: 5 }), endLeader]);
    for (const [index, [payload, leader]] of blocks.entries()) {
      if (index > 0 && silence > 0) pulses.push(silence);
      const block = encodeBlock(payload, { leader, gap: between });
      pulses = pulses.concat(block.slice(0, block.length - (between - behind)));
    }
  }
  return pulses.map((cycles) => lengths[cycles] ?? cycles);
}
