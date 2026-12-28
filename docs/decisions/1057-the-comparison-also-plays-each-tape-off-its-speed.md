# 1057. The comparison also plays each tape off its speed

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1028, 1052, 1058

## Context

- By [ADR-1054](1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md), which tells a copy's pulses
  apart halfway between the tape's own lengths, these ROMs read a tape whose pulses are 0.59 to 1.9 times their lengths.
  The method is the project's own, because no description gives a C64's, or the speeds at which its reader stops.
  [Issue #330][issue-330] asks where that is, and whether these ROMs read every tape that a C64 reads.
- By [ADR-1052](1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md), `tools/roms-compare.mjs` loads the
  tape of each set with both sets and says which set loaded which tape. Its deck plays each pulse as it was written, so
  it shows nothing of another speed.
- Item 2 of [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), by which a
  report records what was typed and shown and nothing else of a ROM, keeps times and counts of cycles out of a report.
  A multiple of a pulse's length is neither: the tool chooses it, and it is the same for any ROM. Whether a program
  loaded is on the screen, in what `LIST` shows.
- A reader that finds no countdown on a tape waits for a pulse when the tape has run out, as these ROMs do. A line that
  reads has three minutes of the C64's time, and a tape of the comparison runs for about one.

## Decision

`tools/roms-compare.mjs` also loads the tape of each set with both sets while each of its pulses is a multiple of its
length, from 0.7 to 1.4 times, and its report says for each multiple which set loaded which tape.

1. **The multiples** are 0.70 to 1.40 in steps of 0.05, 15 of them, with 1.00, the tape as it was written, among them.
   Below 1 the tape runs fast, and above 1 slow. Every pulse of a tape has the same multiple. The tapes that `--tapes`
   makes, by [ADR-1058](1058-the-comparison-has-both-sets-read-tapes-it-made.md), by which both sets also read tapes in
   layouts of the repository's own, are read as they are made, at no other multiple.
2. **The lines.** A program with `saved` lines also has `atMultiples` ones, which are typed for each tape, multiple and
   set on a machine that has just started: a `LOAD` that names the first program saved, and `LIST`. The name keeps a set
   that misses the first program from loading the second, which has the same lines, in its place.
3. **What the report adds.** A table in every report: for each tape and set, `yes` under each multiple at which the
   program loaded, as item 2 of ADR-1052 tells it, and `NO` under the others. The rows of the screen that differ off a
   tape's speed are not reported, and don't count a program as one that differs.
4. **What stays out** is what item 3 of ADR-1052 names: no pulse, no length or number of pulses, no time, no byte.
5. **A tape that has run out.** A typed line that reads is given up ten seconds of the C64's time behind the tape's last
   pulse, and counts as one that didn't come back.

This adds to item 1 of ADR-1028 and to items 1, 2 and 5 of ADR-1052, and replaces two of that record's consequences:
that a swap shows nothing of another deck's speed, and that a run stays under a minute. It changes item 6 of
[ADR-1058](1058-the-comparison-has-both-sets-read-tapes-it-made.md), by which `--tapes` has both sets read made tapes:
without the option, the tool does what ADR-1052 says and also plays each saved tape off its speed. The rest of all three
stays, as do the rules for a run by an agent in [ADR-1043](1043-a-check-is-a-persons-only-when-no-session-can-make-it.md), by
which a check is a person's only when no session can make it.

## Options considered

- **Steps of 0.05.** Chosen. The table places a limit within a twentieth, in 60 loads that take about a minute.
- **Steps of 0.1.** Half the loads, and a limit is known half as well.
- **A search for the exact limit of each set.** It would read a threshold of the supplied ROM off to a cycle, which
  measures its code, as item 2 of ADR-1028 has it. Rejected.
- **Multiples beyond 0.7 and 1.4.** These are the speeds that the tests hold these ROMs to and that the issue names. A
  C64 that reads at every multiple up to an end of the table may read further still. Rejected.
- **The rows that differ at each multiple.** Up to 60 more screens in a report, for an answer that is one word each.
  Rejected.
- **The number of each set's loads alone,** or its first and last multiple. It would hide a set that fails between two
  multiples at which it loads. Rejected.

## Consequences

- One run on the maintainer's machine shows, for PAL and, with `--ntsc`, for NTSC, between which two multiples a C64's
  own reader stops, or that it reads at all of them, and any multiple at which it reads a tape that these ROMs don't.
- The run takes a minute or two, and up to about twice that when a set reads few of the tapes (both are estimates).
- The deck gives every pulse the same multiple, so the table shows nothing of a speed that changes along the tape, a
  worn tape or a head out of line.
- A `NO` is a lead like any other: these ROMs change on a published description, or as the maintainers decide on an
  issue.

## References

- [Issue #330][issue-330] and [issue #303](https://github.com/NCodeGroup/c64-roms/issues/303), which had these ROMs read
  a tape off its speed.
- [comparison.md](../designs/own-roms/comparison.md), which says how the tool is used.

[issue-330]: https://github.com/NCodeGroup/c64-roms/issues/330
