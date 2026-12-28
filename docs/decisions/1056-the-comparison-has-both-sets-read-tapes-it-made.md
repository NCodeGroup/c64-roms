# 1056. The comparison has both sets read tapes it made

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1052

## Context

- By [ADR-1052](1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md), the comparison swaps a tape and says
  which set loaded it. Its report holds no pulse, count or time of a tape, so it tells that a supplied KERNAL doesn't
  read a tape that `SAVE` wrote here, and not why.
- A run of it, [issue #312](https://github.com/NCodeGroup/c64-roms/issues/312), shows such a tape. The supplied KERNAL
  loads its first program on PAL and NTSC, finds its second on PAL and not on NTSC
  ([issue #320](https://github.com/NCodeGroup/c64-roms/issues/320)), and on both doesn't end a search at its end-of-tape
  block ([issue #319](https://github.com/NCodeGroup/c64-roms/issues/319)). It reads its own tape each time.
- The tape of these ROMs has the layout of
  [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md), by which `SAVE` writes a
  gap after each copy and leaders of 27,136 and 6,656 pulses, and these ROMs and the test machine's decoder read it. No
  published description says how a C64's KERNAL finds a block, corrects for a tape's speed or passes a program it
  skips, so none says what it misses on that tape.
- The published descriptions differ from that layout in four things. SID Preservation has 78 short pulses behind a
  second copy's marker, where `SAVE` writes 79. It has a silence of roughly 0.4 seconds between a header and its
  program and one before an end-of-tape header, and Simon's guide has one before a header, where `SAVE` writes none.
  Its TAP values `$30`, `$42` and `$56` are pulses of 384, 528 and 688 cycles, where `SAVE` writes 364, 518 and 688
  most often and the test machine's encoder 360, 524 and 688. And the C64-Wiki has 60 short pulses behind each copy's
  long one, where `SAVE` writes 80, and 2 seconds of leader, 6,656 pulses, before an end-of-tape header, where `SAVE`
  writes 27,136.
- A change to `SAVE`'s layout takes bytes of the KERNAL's leases, and only a run on the maintainer's machine shows
  whether the supplied KERNAL reads the result
  ([ADR-1043](1043-a-check-is-a-persons-only-when-no-session-can-make-it.md), by which a check is a person's only when
  no session can make it).
- A tape that the test machine's encoder writes holds nothing of a supplied ROM when its bytes are those of a tape these
  ROMs saved and its layout is the repository's.

## Decision

With `--tapes`, `tools/roms-compare.mjs` also has both sets read tapes that it makes, and its report names each by the
name the repository gives it.

1. **The made tapes.** `tools/roms-compare-tapes.mjs` holds their layouts. Each tape is the programs that the test
   machine's decoder finds on the tape this repository's ROMs saved in the swap, written by its encoder in one layout:
   ADR-1023's, one that a published description gives whole, or ADR-1023's with one thing changed in which the
   descriptions differ.
2. **How they are read.** Both sets read each with the lines of the swap's program, each on a machine that has just
   started, as item 1 of ADR-1052 has them read a saved tape.
3. **What the report adds.** For each made tape, its name and whether each set loaded it, and that name with each typed
   line whose rows differ. A name says what the layout is, in the repository's numbers or a published description's.
4. **What stays out.** Of a tape that a set saved, everything that item 3 of ADR-1052 keeps out. Nothing of the tape
   that the supplied ROMs saved goes into a made tape, and the tool writes no file.
5. **A lead.** Which made tapes a supplied KERNAL reads is a lead to what its reader needs of a tape. A change to
   `SAVE` rests on the published description of the layout, by item 6 of
   [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), by which a comparison
   records what was typed and shown and nothing else of a ROM.
6. **Without the option,** the tool does what ADR-1052 says and nothing more.

Items 1 to 3 add to items 1 and 2 of ADR-1052. The rest of that record stays.

## Options considered

- **Change `SAVE` to one published layout and run the comparison again.** Each try takes bytes of the leases and a run
  on the maintainer's machine, and a try that fails says nothing of the other layouts. Rejected.
- **Print what the decoder finds on the tape the supplied ROMs saved.** It would show the difference at once, and it is
  that ROM's counts and times, which ADR-1052 keeps out. Rejected.
- **Make the tapes from the tape the supplied ROMs saved, each with one thing changed.** Which change breaks a tape
  would tell what that tape holds. Rejected.
- **Read the made tapes in every run.** They take about a minute more, for a question that a run without a difference
  on tape doesn't ask. Rejected.
- **Made tapes behind an option, each named for its layout.** One run tells which published layout a supplied KERNAL
  reads, in numbers that are public. Chosen.

## Consequences

- One run on the maintainer's machine, on PAL and on NTSC, narrows what the supplied KERNAL misses on a tape of these
  ROMs to a count of pulses, a silence or the pulses' lengths, or shows that it reads no published layout that the
  encoder writes.
- A made tape that one line reads can fail on another: in the run of #312 the supplied KERNAL found a block of the tape
  of these ROMs on PAL that it missed on NTSC. So a run counts, for each made tape, the lines that differ on both
  machines.
- `tools/roms-compare-tapes.test.mjs` reads each made tape with this repository's ROMs, so a layout that they can't
  read fails there.
- A layout or a length that another description gives is one more entry in `tools/roms-compare-tapes.mjs`.

## References

- [Issue #320](https://github.com/NCodeGroup/c64-roms/issues/320),
  [issue #319](https://github.com/NCodeGroup/c64-roms/issues/319) and
  [issue #312](https://github.com/NCodeGroup/c64-roms/issues/312), whose run found both.
- [comparison.md](../designs/own-roms/comparison.md), whose section "The Made Tapes" says how the option is used.
- SID Preservation, [Tape Format](https://sidpreservation.6581.org/tape-format/), read on 2026-12-28: the TAP values,
  the silences and the `$4E` short pulses behind a second copy.
- Peter Schepers, [TAP](https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT), revision 1.1, read on 2026-12-28: a TAP
  value is eight cycles.
- [Simon's Mostly Reliable Guide to the Commodore Tape Format](https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf),
  read on 2026-12-28: "Diversion – Before the Header", and a gap and a trailer of `$50`.
- C64-Wiki, [Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding), read on 2026-12-28: a long pulse
  and 60 short ones behind a copy, and a leader of "10 seconds for the first block or 2 seconds for every other block".
