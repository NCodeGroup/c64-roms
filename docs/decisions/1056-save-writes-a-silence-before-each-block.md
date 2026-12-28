# 1056. SAVE writes a silence before each block

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1023

## Context

- Item 4 of [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md), which gives
  `SAVE` its gaps and leaders, puts no silence on the tape: a block's leader follows the 80 short pulses behind the
  block before it. The record weighs a silence and finds that the leader gives the motor its time and that "a silence
  carries nothing".
- Two published descriptions put silences on a C64's tape. SID Preservation's [Tape Format][sid] has "silence (roughly
  0.4 seconds)" between a header's second copy and its program, and "Silence (around 0.34 seconds)" before the
  end-of-tape header behind a data file. [Simon's guide][simon] says on page 3: "To allow the motor to reach a constant
  speed and for the tape tension to become even a period of silence is written before the header." C64-Wiki's
  [Datassette Encoding][wiki] names none. No description says what a C64's reader needs behind a block. Each was read
  on 2026-12-28.
- The comparison that [#312][issue-312] asks for ran a C64's own KERNAL, by its file's name 901227-03, on a tape of this
  `SAVE`, which held a program and the same program again with an end-of-tape block. `LOAD` read the first program on
  PAL and NTSC. On NTSC, `VERIFY` of the second printed `FOUND` for the first and then `?DEVICE NOT PRESENT ERROR`
  ([#320][issue-320]), and on both machines the search for a name that the tape lacks did not end
  ([#319][issue-319]). On the tape that the same KERNAL wrote, every line showed the same screen with both sets of ROMs.
  Such a report is a lead and no source ([comparison.md](../designs/own-roms/comparison.md#sharing-it)), and it shows no
  pulse of either tape.
- The test machine's deck keeps no time while the motor is off and none before a tape's first edge
  ([simulator.md](../designs/own-roms/simulator.md#the-tape-deck)). So on that comparison's tapes a silence that a
  `SAVE` writes stands between a header and its program and before the end-of-tape header, and none between the two
  programs. On NTSC that KERNAL lost its way between the first program's header and the second's, a stretch that
  begins with a silence on a tape as the descriptions have it and with none on this `SAVE`'s.
- Without this record `tape_motor` holds 76 of its 90 bytes and `tape_file` 260 of its 270, and an anchor stands behind
  each, so no code outside the two moves ([kernal.md](../designs/own-roms/kernal.md#the-tape)). RS-232's sections
  follow `tape_line`.

## Decision

`SAVE` writes a silence of 0.4 seconds before each block: the header's, the program's and the end-of-tape block's.

1. **The silence** is `tape_quiet`: the motor runs and the write line stays low for 393,339 cycles from the routine's
   `jsr` to its `rts`, which by its instructions are 219 turns of a loop of 1,796 cycles, less 1, and 16 around them.
   That is 0.40 seconds on PAL and 0.38 on NTSC. The STOP key is not looked at in it.
2. **Its place** is before each block's leader. The first begins as the motor starts, and each other one follows the 80
   short pulses behind the block before.
3. **What this replaces.** Item 4 of ADR-1023. Its other items hold: the leaders, the long pulse and 80 short ones after
   each copy, and the end-of-data marker.
4. **Bytes.** `tape_quiet` stands in `tape_motor`, which holds 88 of its 90 bytes, and `tape_save` calls it three
   times, so `tape_file` holds 269 of its 270. No lease's size changes, and no code outside those two leases moves.
5. **Reading** stays as it is. A silence ends as one long pulse, which no countdown follows, so `LOAD` and `VERIFY`
   pass it as item 2 of
   [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md) says, by which a
   search goes on at the next run of short pulses.

## Options considered

- **A silence before each block.** Chosen. It is one rule, it has each silence that a description names, and it costs
  21 bytes and 0.4 seconds a block.
- **No silence,** as ADR-1023 has it. A C64's own KERNAL does not search this tape to its end, and the silences are
  where the descriptions and this tape differ at the boundaries of blocks.
- **A silence only between a header and its program and before the end-of-tape header,** SID Preservation's two. Three
  bytes fewer. A header's block then begins while the motor speeds up, which is what Simon's guide gives the silence
  for.
- **78 short pulses after a second copy,** SID Preservation's count, with or without the silences. ADR-1023 chose 80
  for both gaps and the report points at no gap.
- **A longer leader in place of the silence.** No description has one.
- **Timer B for the silence,** as for a pulse. It takes about 25 bytes, more than `tape_motor` has free. A silence's
  length is no count that a reader measures, so a loop of instructions serves, and a `.cerror` holds its branches to
  one page.
- **The call in `tape_block`,** once for all three blocks. It adds 3 bytes to `tape_line`, behind which RS-232's
  code would move.

## Consequences

- A `SAVE` takes 0.8 seconds longer, and 1.2 with an end-of-tape block.
- Whether a C64's own KERNAL then searches this tape to its end is not known until the comparison runs again on the
  maintainer's machine. [#319][issue-319] and [#320][issue-320] are the leads, and [#334][issue-334] tracks that run.
  If the difference stays, the silences still stand as the descriptions have them, and the cause lies elsewhere.
- On the test machine a silence lengthens the 80th pulse of the gap before it, since a pulse there runs from one rising
  edge of the write line to the next, and the first silence shows on no tape.
- `tape_file` has 1 byte left and `tape_motor` 2. A change that needs more of either finds its bytes as item 4 of
  [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md) says, which gives the order
  in which a full lease gets room.

## References

- [Issue #319][issue-319].
- [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md): `SAVE`'s gaps and
  leaders, and no silence.
- [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md): the tape's leases, and where
  a full one gets room.
- [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md): a countdown
  follows 16 short pulses.
- `tape_quiet` and `tape_save` in `roms/kernal/tape.asm`, [kernal.md](../designs/own-roms/kernal.md#the-tape), and
  "SAVE writes a silence before each block" in `tools/roms-kernal-tape.test.mjs`.

[issue-312]: https://github.com/NCodeGroup/c64-roms/issues/312
[issue-319]: https://github.com/NCodeGroup/c64-roms/issues/319
[issue-320]: https://github.com/NCodeGroup/c64-roms/issues/320
[issue-334]: https://github.com/NCodeGroup/c64-roms/issues/334
[sid]: https://sidpreservation.6581.org/tape-format/
[simon]: https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf
[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
