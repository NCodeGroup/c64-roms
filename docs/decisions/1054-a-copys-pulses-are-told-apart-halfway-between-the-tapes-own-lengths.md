# 1054. A copy's pulses are told apart halfway between the tape's own lengths

- **Status:** Accepted (amended by 1060)
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1004, 1005, 1040

## Context

- Item 4 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which
  fixes the tape's format, tells pulses apart at 442 and 605 cycles, the midpoints between 360, 524 and 687, and
  corrects no speed; item 4 of
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which shares out the
  KERNAL's free bytes, leaves the correction out. On the test machine `LOAD` reads a tape whose pulses are 0.886 to 1.14
  times those lengths and none beyond them ([#303][issue-303]).
- A C64 reads tapes further off: "the sequence of short pulses written on the leader is used to synchronize the read
  routine timing to the timing on the tape", which "allows a very wide variation in tape speed" (SID Preservation,
  [Tape Format][sid]); the KERNAL "calculates a speed correction factor" in the leader, "since tape speed might vary for
  different motors" (C64-Wiki, [Datassette Encoding][wiki]). The published memory map has an "adjustable timing constant
  for tape reads" at `$92` and says of `$B1` that it "is also used in the timing of tape reads" (Sheldon Leemon,
  [*Mapping the Commodore 64 & 64C*][mapping], locations 146 and 176-177). None of them says how the constant is worked
  out, so the method is the project's own. Each was read on 2026-12-28.
- The descriptions differ in the lengths themselves: the wiki's 352, 512 and 672 microseconds are 360, 524 and 687
  cycles, and SID Preservation's `$30`, `$42` and `$56` of a `.tap` image are 384, 528 and 688. A tape written on a PAL
  machine is 3.8 percent slow on an NTSC one, by the wiki's two clocks.
- A bit is a short and a medium pulse and a byte begins with a long and a medium one, so only a leader or a gap holds
  more than two short pulses in a row;
  [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md), by which a
  countdown follows 16 short pulses, builds on that.
- Without this record, `tape_line` holds 385 of its 420 bytes and `tape_copy` 133 of its 139.

## Decision

The reader measures each copy's pulses on the tape and tells them apart halfway between them.

1. **A count.** `tape_read_pulse` gives each pulse a count in one byte: a quarter of the cycles that timer B counted. A
   pulse is short when its count is below the one in `$92`, long when it is not below the one in `$B1`, and medium
   between. A pulse for which the timer counted 1,024 cycles or more, and the one that ends a wait of 65,536, has the
   count `$FF` and is long.
2. **In the search for a countdown** a pulse is short when its count is less than a quarter above the count of the pulse
   before it, and the first pulse of a search is short unless its count is `$FF`. The 16 short pulses of item 1 of
   ADR-1040 are 16 such pulses in a row, at any speed, and the reader follows a leader whose speed changes. A bit's
   medium pulse is at least 1.37 times its short one, so a block's bytes hold no such run.
   A count above 204 takes that sum past 255, so `$92` wraps to a small count and the run starts anew. A
   short pulse has such a count only on a tape more than about 2.3 times its length, where the timer cannot tell the
   medium pulse from the long one.
3. **The first byte behind the run sets the two counts for its copy.** The pulse behind the run is taken for the byte's
   long pulse, whatever its count, and the next one for its medium pulse. `$92` becomes the count halfway between the
   run's last pulse and the medium one, and `$B1` the count halfway between the medium one and the long one. They stay
   until the next search begins, so each copy of each block is measured on its own. When the pulses behind the run are
   no countdown, the search goes on as item 2 of ADR-1040 says.
4. **What this replaces.** In item 4 of ADR-1005, the two sentences that fix the thresholds at 442 and 605 cycles and
   give the tolerance of 11 percent: for a tape with pulses of 360, 524 and 688 cycles the two counts stand for 442 and
   606 cycles. In item 4 of ADR-1004, the tape's speed correction among what is left out; the merge of the two copies
   stays out. In item 1 of ADR-1040, the pulse behind the run need not read long.
5. **Bytes.** `tape_read_leader` and `tape_read_first` stand in `tape_line`, which holds 412 of its 420 bytes, and the
   search in `tape_copy` holds 136 of its 139. No lease's size changes.
6. **Work bytes.** `$92` and `$B1`, which the published map gives the tape's timing; `$A7` while a count's bits are
   shifted; and `$A3` and `$A4` for the counts of the long pulse and of the run's last pulse, before a byte's bits use
   them.

## Options considered

- **Halfway between the tape's own three lengths.** Chosen. It is right for both published sets of lengths at any speed,
  and for a tape as ADR-1005 has it the counts are that record's thresholds. A copy's counts rest on three pulses, and
  one that is off moves a count by half as much.
- **Fixed ratios of the leader's short pulse.** 19 bytes fewer. A medium pulse is 1.46 times the short one by one
  description and 1.38 by the other, and a long one 1.91 and 1.79 times, so no ratio stands halfway for both.
- **The fixed thresholds of ADR-1005.** A tape more than about 11 percent off does not read, which is what #303 reports.
- **Measuring again at every byte's long and medium pulse.** It follows a speed that changes inside a copy, and every
  byte then rests on two pulses of its own. The second copy and the next block are measured anew as it is.
- **An average of the leader's pulses.** 7 of the 8 bytes that `tape_line` has left, for half of one count.

## Consequences

- Counted on 2026-12-28 on the ROMs of `main` at `3d71246` with this change: on the test machine `LOAD` and `VERIFY`
  read a tape whose pulses are 0.59 to 1.9 times their lengths, with either set of lengths, and on VICE 3.7.1's `x64sc`
  `LOAD` reads every one tried, from 0.6 to 1.6 times. Below 0.59 a short pulse ends before the reader is back at its
  wait, 208 cycles after an edge.
- With every pulse off by up to a part of its length, each on its own, the fixed thresholds read 24 of 24 tapes at 11
  percent, and this reader 24 of 24 at 8 percent and 19 of 24 at 9, counted on the same day and ROMs.
- A read finds a block when it begins 24 short pulses or more before the countdown, where the consequences of ADR-1040
  give 16: the first ones are cut short or come while the reader catches up. A gap between two copies has 60 or more.
- The speed is measured once for each copy. A copy whose speed changes by about a tenth between its countdown and its
  checksum fails as one with a bad pulse does.
- `tape_line` has 8 bytes left and `tape_copy` 3, so the merge of a block's two copies, [#304][issue-304], needs bytes
  that a record of its own gives it.
- The test machine and VICE play a tape's pulses as they are written. How a worn tape or a deck's own motor reads is not
  checked, and neither is whether a C64's own ROMs read the same range of speeds: no description gives their limits, and
  only a comparison on the maintainer's machine can show them.

## References

- [Issue #303][issue-303].
- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md): where the tape's code goes
  and what it leaves out.
- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md): the tape's
  format and its fixed thresholds.
- [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md): a countdown
  follows 16 short pulses.
- `tape_read_pulse`, `tape_read_leader`, `tape_read_first` and `tape_read_copy` in `roms/kernal/tape.asm`,
  [kernal.md](../designs/own-roms/kernal.md#the-tape), and the tests in `tools/roms-kernal-tape-read.test.mjs` and
  `tools/roms-kernal-tape-load.test.mjs`.

[issue-303]: https://github.com/NCodeGroup/c64-roms/issues/303
[issue-304]: https://github.com/NCodeGroup/c64-roms/issues/304
[mapping]: https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt
[sid]: https://sidpreservation.6581.org/tape-format/
[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
