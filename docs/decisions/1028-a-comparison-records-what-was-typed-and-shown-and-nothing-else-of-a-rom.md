# 1028. A comparison records what was typed and shown, and nothing else of a ROM

- **Status:** Accepted (amended by 1043, 1052 and 1059)
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1001

## Context

- Phase 6 of [the ROMs' design](../designs/own-roms.md#rollout-and-phases) is a tool that plays the same programs on
  this repository's ROMs and on Commodore's, run by a person who has those, and reports each difference. Its open
  question Q2 asks what the report records, so that it can be shared without sharing anything of the ROM.
- Item 2 of [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), which has the
  ROMs built here from published descriptions, says that no Commodore ROM, listing or disassembly is used or consulted.
  A tool that opens such a file on a person's machine needs a rule for what comes out of it.
- What a program prints is the machine's published behaviour: the words BASIC prints, the results of its arithmetic and
  the rows they land on, which anyone sees on a C64 and which manuals print. A ROM's bytes are its maker's work.
- Two kinds of output would carry bytes of a ROM: a program that reads them, as with `PEEK` or with the 1541's
  memory-read command, `M-R`, and an error of the test machine, which names the instruction it stopped at and its
  address.

## Decision

`tools/roms-compare.mjs` reports the lines it typed and the rows of text that differ on the screen, from both sets of
ROMs, and nothing else of the supplied ones.

1. **What is recorded.** For each program that differs: its lines, which this repository holds, and for each line typed
   the number of each row of the screen that differs, with the row's text from both sets. A typed line that comes back
   to wait for a key on one set alone is recorded as that alone, and no line typed behind it is compared.
2. **What is never recorded.** No byte, size, checksum, file name or picture of a character of a supplied ROM, no
   address, register, trace or instruction, no error of the test machine, and no time or count of cycles, which measures
   the code. The character set isn't compared, because its glyphs are its bytes.
3. **The programs are the repository's.** They are in `tools/roms-compare-programs.mjs`, and a person can't name
   another. None holds `PEEK`, `POKE`, `SYS`, `USR` or `WAIT`, and one that opens a drive's command channel does so with
   no command or with `I0` and writes nothing to it, so none prints a ROM's bytes, which a test checks.
4. **The files stay where they are.** The tool reads each supplied file, takes none that lies inside the repository's
   folder, and writes no file: the report goes to the terminal.
5. **A person runs it on ROMs they have.** An agent never gives the tool another maker's ROM or looks for one, and no
   test and no CI job does: the tests give it this repository's ROMs, as they are or with a few bytes changed, and bytes
   that they make up.
6. **A report is a lead, not a source.** Anyone, an agent too, may read a shared report, because it holds nothing of a
   ROM but what a program printed. A test's expected output still comes from a published description of the behaviour,
   and so does a fix. Where a report shows a difference that no published description settles, the maintainers decide on
   its issue.

This changes one thing in ADR-1001's item 2: a person may run their own copy of a Commodore ROM beside these ROMs, with
this tool. No ROM, listing or disassembly is used or consulted to write, build, test or release the ROMs, as that item
says.

## Options considered

- **Record the state of the machine, such as memory and registers.** It would find more differences, but the contents of
  the ROM's own variables, stack and addresses trace its code. Rejected.
- **Record a checksum, so that a report names the ROM's revision.** It is derived from the ROM's bytes, and the person
  can write the number printed on the chip instead. Rejected.
- **Record times.** The number of cycles a program takes differs between any two ROMs, and the published figures of
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md), by which a counted timing matches
  exactly and a timed one within a tenth, judge the timings. Rejected.
- **Let a person name a program of their own.** One `PEEK` in it puts the ROM into the report, and a check for each way
  to read memory from BASIC would have to be complete for programs nobody here has read. Rejected.
- **Print only the names of the programs that differ.** Nobody could tell from it what to fix, since the person can't
  send the ROM. Rejected.

## Consequences

- A person can share a report in an issue as it is, and an agent can work from it.
- A difference that shows only in time, sound, colour, memory or on a tape isn't found.
- A program added to the list keeps to item 3. The test fails on a line whose text, as typed, breaks it; what the
  editing keys compose on the screen, such as a word with a letter deleted from it, is for the review of the program.
- The project can't run the comparison itself, so a mistake that shows only with Commodore's ROMs, such as hardware the
  test machine lacks, is found by the person who runs it.

## References

- [Issue #15](https://github.com/NCodeGroup/c64-roms/issues/15).
- [The ROMs' design](../designs/own-roms.md), its [provenance rules](../designs/own-roms.md#provenance) and
  `docs/designs/own-roms/comparison.md`, which says how the tool is used.
- [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md):
  The ROMs are built from this repository and released as checksummed files.
- [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md):
  Counted timings match exactly and timed ones within a tenth.
