# 1061. SAVE's pulses have the TAP values of a C64's tape

- **Status:** Accepted (amended by 1062)
- **Date:** 2026-12-29
- **Deciders:** The maintainers
- **Amends:** 1005, 1023

## Context

- Item 4 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which
  fixes the tape's format, has `SAVE` turn the write line over every "180, 262 and 344 cycles for a short, medium and
  long pulse". Those are pulses of 360, 524 and 688 cycles, which its context works out from the 352, 512 and 672
  microseconds of C64-Wiki's [Datassette Encoding][wiki] at an NTSC machine's clock.
- The published descriptions differ in the lengths. SID Preservation's [Tape Format][sid] gives the same microseconds
  and, beside each, the pulse's value in a `.tap` image of a tape: "(S)hort : TAP value $30", "(M)edium : TAP value
  $42" and "(L)ong : TAP value $56". A value is eight cycles: "pulse length (in seconds) = (8 * data byte) / (clock
  cycles)" (Peter Schepers, [TAP][tap], revision 1.1). So that page's tape has pulses of 384, 528 and 688 cycles: a
  short one 24 cycles longer than the wiki's, a medium one 4 longer and the same long one. Each page was read on
  2026-12-29. [ADR-1054](1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md), by which a
  copy's pulses are told apart halfway between the tape's own lengths, names the same difference.
- The comparison of [#348][issue-348], run on 2026-12-28 on `main` at `c7903cf`, had a C64's own KERNAL, by its file's
  name 901227-03, read a tape of this `SAVE` and seven tapes that the tool made of that tape's programs
  ([ADR-1058](1058-the-comparison-has-both-sets-read-tapes-it-made.md), by which the comparison has both sets read
  tapes it made), on PAL and on NTSC. It read every line of the two made tapes whose pulses are 384, 528 and 688
  cycles, one of them with `SAVE`'s gaps and silences. Of the five whose pulses are 360, 524 and 688 cycles, or the
  364, 518 and 688 that `SAVE` wrote most, it read every line on both machines of one alone, `SAVE`'s layout without
  its silences. On the tape that `SAVE` wrote and on the made one with its layout, a search for a name that the tape
  lacks did not end at the end-of-tape block ([#353][issue-353]), and on the first, `VERIFY` of the second program
  printed `?DEVICE NOT PRESENT ERROR` ([#320][issue-320]). The silences of
  [ADR-1056](1056-save-writes-a-silence-before-each-block.md), by which `SAVE` writes a silence before each block,
  ended neither. Such a report is a lead and no source
  ([comparison.md](../designs/own-roms/comparison.md#sharing-it)), and no published description says how a C64's
  reader tells pulses apart.
- `tape_edge` times each half of a pulse with CIA 1's timer B in one-shot mode and waits, in a loop of 7 cycles, for
  bit 0 of `$DC0F` to read 0 ([kernal.md](../designs/own-roms/kernal.md#the-tape)). A half is the latch's count and
  the cycles up to the look that sees the timer stopped, so a pulse has no length to the cycle, and a latch one count
  longer can end a half a whole look later. Of a 6526's timer A, "Two clocks after bit 0 in the CRA has been set to 1,
  the timer will start counting", and "Timer B works similar" (Wolfgang Lorenz,
  [A Software Model of the CIA6526][lorenz], version 2.15, read on 2026-12-29). The test machine counts a whole
  instruction at a time and has no such delay ([simulator.md](../designs/own-roms/simulator.md#cias)), so a half can
  end at another look there than on a 6526.
- `tape_line` holds 412 of its 420 bytes, and
  [ADR-1060](1060-a-tape-blocks-second-copy-gives-the-bytes-that-its-first-could-not-read.md), by which a tape block's
  second copy gives the bytes that its first could not read, gives the 8 that are free to the reader.

## Decision

`SAVE` writes each pulse at the length that SID Preservation's TAP value gives its kind: `$30`, `$42` and `$56`, which
are 384, 528 and 688 cycles.

1. **The latches.** Timer B's latch for a half of a short, a medium and a long pulse is 181, 252 and 332: a half of
   193, 264 and 344 cycles less the 12 that `tape_edge` takes from one start of the timer to the next. The long pulse's
   latch is ADR-1005's.
2. **A pulse** is within one TAP value, 8 cycles, of 384, 528 or 688, and the pulse that a tape has most of each kind
   has its kind's TAP value: from 384 to 391 cycles, from 528 to 535 or from 688 to 695. Counted on 2026-12-29 on the
   ROMs of `main` at `78a4057` with this change, on the test machine, on PAL and NTSC alike, a short pulse is 387 to
   392 cycles, a medium one 527 to 533 and a long one 688 or 690.
3. **A leader's pulses and a gap's** are 390 cycles each, by the same count. `tape_block` loads X before each of its
   two loops of short pulses and not in the loop: two cycles more in a loop end each of its pulses a look later, at 392
   cycles, the next TAP value.
4. **What this replaces.** The lengths of the half-periods in item 4 of ADR-1005, and the pulse lengths that its
   context works out, and the leaders' durations in item 3 of
   [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md), which are at 390 cycles a
   pulse (Consequences). Its timer, its interrupts and the rest of the record hold. Reading stays as ADR-1054 has it: a
   copy's own pulses set the counts that tell them apart.
5. **Bytes.** Two bytes of the latches' table change, and in `tape_block` two `ldx #0` stand before a label instead of
   behind it. No lease's size changes and no other code moves.

## Options considered

- **Latches of 181, 252 and 332.** Chosen. It costs no byte, and the test machine and VICE write the same tape. On
  2026-12-29, for `SAVE"HI",1,3` of a program of one line, VICE 3.7.1's `x64sc` wrote, in its image's steps of 8
  cycles, 384 for 68,172 of 69,074 short pulses and 392 for the others, 528 for every medium one and 688 for every long
  one, on PAL and NTSC. In those steps the test machine's tape differs in six short pulses.
- **The lengths of ADR-1005,** the wiki's. A C64's own KERNAL misses blocks of four of the five tapes with such pulses
  in the run of #348.
- **A latch of 180 for the short pulse,** which is 12 less than half of 384. Counted on 2026-12-29 on the ROMs of
  `main` at `78a4057` with that latch, a short pulse is 378 to 384 cycles on the test machine and a leader's is 383,
  while VICE writes the tape it writes with 181 but for six pulses: on the test machine the high half of a short pulse
  ends a look sooner than on VICE. The tests would hold a tape that VICE doesn't write.
- **Timer B left running, with the look at its flag in `$DC0D`.** No time is lost between a look and the next start.
  Counted on 2026-12-29 on a draft of it over `main` at `a103401`, a leader's pulse is 384 cycles on the test machine
  and in VICE's image alike, and every other pulse is within 6 cycles of its length. It costs 3 bytes, and it rests on
  that flag: "many CIAs exhibited a defect in which the part would fail to generate a timer B hardware interrupt if the
  interrupt control register (ICR) was read one or two clock cycles before the time when the interrupt should have
  actually occurred" (Wikipedia, [MOS Technology CIA][cia], "Errata", read on 2026-12-29). A loop that looks every 7
  cycles reads the register in those two cycles for about two halves in seven, and a half whose flag is lost lasts
  until the timer runs out again. Rejected.
- **One start of the timer for each pulse, and a loop of instructions for its first half.** One look instead of two
  then ends a pulse, and its length can be set to the cycle. It takes about 6 of the 8 bytes of `tape_line` that
  ADR-1060 gives the reader, and it brings a pulse no nearer its TAP value than the chosen latches do. Rejected.
- **The test machine's encoder at 384, 528 and 688 too.** `LOAD`'s tests then read no tape of the wiki's lengths. The
  encoder keeps them, and the comparison's made tapes hold both.

## Consequences

- At 390 cycles a pulse, a header's leader is 10.7 seconds on PAL and 10.3 on NTSC, and a program's is 2.6 and 2.5.
  Most of a tape is its leaders.
- Whether a C64's own KERNAL then reads this `SAVE`'s tape to its end is not known until the comparison runs again on
  the maintainer's machine, as [#360][issue-360] asks. [#353][issue-353] and [#320][issue-320] are the leads. If a
  difference stays, the lengths
  still stand as SID Preservation has them, and the cause lies elsewhere.
- The comparison's made tape with the lengths that `SAVE` writes most has pulses of 390, 532 and 688 cycles. The one
  laid out as `SAVE` lays a tape out keeps the encoder's 360, 524 and 688, so the next run shows both beside the tape
  that `SAVE` wrote.
- The test machine and VICE write the same tape with these latches and not with every other. A change of the latches,
  of the code between two pulses or of the test machine's timers is checked on both. On the test machine, "SAVE writes
  each kind of pulse at the length of its TAP value" in `tools/roms-kernal-tape.test.mjs` fails when the pulse that a
  tape has most of a kind leaves its TAP value, or when a pulse is more than 8 cycles from its length.

## References

- [Issue #353][issue-353], [issue #320][issue-320] and [issue #348][issue-348], whose run is the lead.
- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md): the tape's
  format, and the pulse lengths this record replaces.
- [ADR-1054](1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md): how the reader tells a
  copy's pulses apart.
- [ADR-1058](1058-the-comparison-has-both-sets-read-tapes-it-made.md): the made tapes, and what a run of them is.
- [ADR-1060](1060-a-tape-blocks-second-copy-gives-the-bytes-that-its-first-could-not-read.md): the bytes of
  `tape_line` that the reader takes.
- `tape_pulse`, `tape_edge` and `tape_block` in `roms/kernal/tape.asm`, and
  [kernal.md](../designs/own-roms/kernal.md#the-tape).

[issue-320]: https://github.com/NCodeGroup/c64-roms/issues/320
[issue-348]: https://github.com/NCodeGroup/c64-roms/issues/348
[issue-353]: https://github.com/NCodeGroup/c64-roms/issues/353
[issue-360]: https://github.com/NCodeGroup/c64-roms/issues/360
[cia]: https://en.wikipedia.org/wiki/MOS_Technology_CIA
[lorenz]: https://ist.uwaterloo.ca/~schepers/MJK/cia6526.html
[sid]: https://sidpreservation.6581.org/tape-format/
[tap]: https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT
[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
