# 1052. The comparison swaps a tape and says which set loaded it

- **Status:** Accepted (amended by 1057 and 1058)
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1028

## Context

- [Issue #305][issue-305] asks whether a C64's KERNAL loads a tape that `SAVE` wrote here, and the reverse.
  [ADR-1049](1049-a-tapes-type-3-program-loads-where-it-was-saved-and-bit-0-of-the-secondary-address-moves-any-other.md),
  by which a tape's header and the secondary address say where a program loads, rests on published descriptions, and no
  Commodore ROM has read such a tape.
- By [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), a comparison records
  what was typed and shown and nothing else of a ROM: `tools/roms-compare.mjs` types each program on both sets, each on
  a machine of its own, and prints the rows that differ. So a difference on a tape isn't found.
- The test machine's deck takes and gives a tape as a list of pulses in memory
  ([simulator.md](../designs/own-roms/simulator.md#the-tape-deck)), so a tape that one set wrote plays under the other.
- The pulses' lengths and numbers are times of the ROM that wrote them, which item 2 of ADR-1028 keeps out of a report.
- When both sets fail to load a tape, both screens show the same error, and no row differs.
- `LIST` prints a program's lines as they were typed, so a screen shows whether a program came off the tape whole.

## Decision

`tools/roms-compare.mjs` saves a program with each set and loads each of the two tapes with both sets, and its report
says for each tape which sets loaded it.

1. **The swap.** A program in `tools/roms-compare-programs.mjs` that has `saved` lines is typed and saved with each set.
   Then each tape is loaded with each set, on a machine that has just started and holds no program. A set loads its own
   tape too, which tells a tape that the other set can't read from a ROM whose tape the test machine doesn't run.
2. **What the report adds.** For each tape, the set that saved it and, for each set, whether it loaded it: yes when
   `LIST`, typed behind the `LOAD`, shows the program's lines. These lines are in every report, also when no row
   differs. A line typed to load a tape, or behind that, whose rows differ names the set that saved the tape.
3. **What stays out.** No pulse, no length or number of pulses, no time, and no byte of a header or a block. The tapes
   stay in memory, and the tool still writes no file.
4. **The program** keeps to item 3 of ADR-1028, in its `saved` lines too, which the same test checks. Without `POKE`,
   `SYS` and `USR` nothing moves BASIC's pointers, so `SAVE` writes the typed program and nothing else.
5. **The deck.** The tool presses its keys, a second behind each line that saves or reads, so that both sets print their
   prompt, and holds the Commodore key while a line reads, which ends the wait behind `FOUND`
   ([ADR-1048](1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md), by which that wait
   lasts ten seconds or until a key).

Items 1 and 2 add to item 1 of ADR-1028, what is recorded, and replace its consequence that a difference on a tape isn't
found. The rest of that record stays, as do the rules for a run by an agent in
[ADR-1043](1043-a-check-is-a-persons-only-when-no-session-can-make-it.md), by which a check is a person's only when no
session can make it.

## Options considered

- **The rows that differ alone, as for every other program.** A tape that neither set loads leaves the same rows on
  both, and a report without a line on the tape reads as a success. Rejected.
- **What the test machine's own decoder finds on each tape,** such as its leaders and checksums. It would say why a tape
  fails, and it would print counts and times of the supplied ROM. Rejected.
- **A tape image written to a file, for an emulator to play.** The file would hold every pulse the supplied ROM wrote,
  and somebody could share it. Rejected.
- **Only the two swapped loads.** A supplied set that loads no tape at all on the test machine would look like one that
  can't read a tape of these ROMs. Rejected.

## Consequences

- One run of the tool on the maintainer's machine answers both questions of [#305][issue-305], for PAL and, with
  `--ntsc`, for NTSC.
- The swap takes most of a run's time, and the run stays under a minute.
- The deck passes a tape's pulses on as they were written, so a swap shows nothing of a worn tape, another deck's speed
  or a head out of line.
- A report that says a set did not load a tape is a lead like any other: why is for the published descriptions of the
  format to say.

## References

- [Issue #305][issue-305] and [issue #112](https://github.com/NCodeGroup/c64-roms/issues/112), which asks for the check.
- [comparison.md](../designs/own-roms/comparison.md), which says how the tool is used.

[issue-305]: https://github.com/NCodeGroup/c64-roms/issues/305
