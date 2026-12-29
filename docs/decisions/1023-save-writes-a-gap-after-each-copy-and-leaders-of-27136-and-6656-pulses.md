# 1023. SAVE writes a gap after each copy of a block, and leaders of 27,136 and 6,656 pulses

- **Status:** Accepted (amended by 1040, 1056 and 1061)
- **Date:** 2026-12-22
- **Deciders:** The maintainers
- **Amends:** 1005

## Context

- Item 2 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md),
  which has programs on tape use the published Datassette format, puts a block's second copy straight after the
  first one's end-of-data marker, with a gap only after the second, and gives leaders of 28,000 and 5,600 short
  pulses, its estimates of 10 and 2 seconds.
- Three published descriptions, read on 2026-12-22, give both. The pulses are short but where a long one is named:

  | | [C64-Wiki][wiki] | [Simon's guide][simon] | [SID Preservation][sid] |
  | --- | --- | --- | --- |
  | Before a header's first copy | 10 seconds | 27,136 (`$6A00`) | 27,136 (`$6A00`) |
  | Before a program's first copy | 2 seconds | 6,656 (`$1A00`) | 6,656 (`$1A00`) |
  | Between the copies | A long one and 60 | A long one and 80 (`$50`) | The end-of-data marker and 79 (`$4F`) |
  | After the second copy | A long one and 60 | A long one and 80 (`$50`) | The end-of-data marker and 78 (`$4E`) |
  | Silence | None | Before the header | About 0.4 seconds between the header and the program |

- The end-of-data marker is a long pulse and a short one. Simon's guide says that the long pulse after a copy and the
  gap's first short one are that marker, and SID Preservation has it after each checksum. The wiki calls it optional
  and draws it after the second copy, before the long pulse.
- Before an end-of-tape header, SID Preservation has 27,136 pulses, as before every header that isn't a sequential
  file's data block. The wiki gives 2 seconds to every block but the first, and Simon's guide gives no number.
- Simon's guide vouches for the VIC-20 and says that other models may differ in small ways. SID Preservation's page is
  about the VIC-20 and the C64.
- Two of the readings that ADR-1005 makes for want of a source are published: the end address in the header is the one
  after the program's last byte (Simon's guide, page 2, and SID Preservation), and a program is one uncut sequence of
  bytes (Simon's guide, page 3).

## Decision

`SAVE` writes a gap of one long pulse and 80 short ones after each of a block's two copies, and leaders of 27,136 and
6,656 short pulses.

1. **A block** is, in this order: a leader; the first copy, which is the countdown `$89` to `$81`, the payload and its
   checksum; one long pulse and 80 short ones; the second copy, with the countdown `$09` to `$01`; one long pulse and 80
   short ones.
2. **The end-of-data marker** after each checksum is that long pulse and the first of the 80 short ones. `SAVE` writes
   no other.
3. **The leader** is 27,136 short pulses before each header's block, the end-of-tape header's too, and 6,656 before the
   program's. That is 9.6 and 2.3 seconds on NTSC, and 9.9 and 2.4 on PAL, at 360 cycles a pulse.
4. **No silence** stands on the tape: the next block's leader follows the 80 pulses of the block before it, and the
   motor runs from the first leader to the last gap.
5. **The rest of ADR-1005 holds:** the pulses, bytes, checksums and headers, when `SAVE` writes an end-of-tape header,
   and how `LOAD` and `VERIFY` read. They find a copy by its countdown, whatever number of short pulses stands before
   it.

## Options considered

- **The second copy straight after the first's marker,** as ADR-1005 has it. No description shows such a tape, and a
  real machine may not read one. Rejected.
- **A gap of 80 pulses,** Simon's guide's. SID Preservation's 79 after the marker between the copies is the same gap,
  since the marker's short pulse is one of the 80, and its 78 after the second copy is one pulse shorter. No description
  gives a longer gap, so it leaves a reader the most time between the copies, and it is one number for both places.
  Chosen.
- **A gap of 60 pulses,** the wiki's. It saves 20 pulses, 7 milliseconds, after each copy, and leaves a reader less
  time. Rejected.
- **Leaders of 28,000 and 5,600 pulses.** They are estimates, where two descriptions agree on the counts. Rejected.
- **6,656 pulses before the end-of-tape header,** the wiki's 2 seconds. It saves about 7 seconds of a `SAVE` with
  secondary address 2 or 3. The longer leader follows the one description that names this block's count, and a reader
  that takes the shorter one takes it too. Rejected.
- **A silence,** before a header, as Simon's guide has it for the motor to reach a constant speed and the tape's tension
  to even out, or between a header and its program, as SID Preservation has it. The leader before each header gives the
  motor 9.6 seconds or more, which is the purpose the wiki gives a leader, and a silence carries nothing. Rejected.

## Consequences

- [#88](https://github.com/NCodeGroup/c64-roms/issues/88) builds `SAVE` from ADR-1005 with items 1 to 4 in place of its
  layout, and its tests expect these counts.
- A tape from another machine has 60 to 80 short pulses between the copies, so `LOAD` never counts them.
- The leaders are 106 and 26 times 256 pulses, the step at which ADR-1005's item 7 looks at the STOP key.
- An end-of-tape header adds about 10 seconds of leader to a `SAVE`.
- The test machine's encoder writes the wiki's 60 pulses and its decoder reads any number
  ([simulator.md](../designs/own-roms/simulator.md#the-tape-format)), so `LOAD` is tested on another gap than the one
  `SAVE` writes.
- The check is still a tape that a real machine reads, as ADR-1005 says: a story that finds a count wrong changes the
  code and the record together.

## References

- [Issue #154](https://github.com/NCodeGroup/c64-roms/issues/154).
- C64-Wiki, [Datassette Encoding][wiki], last edited 5 June 2024, with its diagram "Structure of a file and the data
  blocks".
- [Simon's Mostly Reliable Guide to the Commodore Tape Format][simon], pages 1, 2, 3 and 5.
- SID Preservation, [Tape Format][sid], an extract of Luigi Di Fraia's articles.
- "the decoder reads the layout ADR-1023 gives SAVE" in `tools/c64sim-tape-format.test.mjs`.

[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
[simon]: https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf
[sid]: https://sidpreservation.6581.org/tape-format/
