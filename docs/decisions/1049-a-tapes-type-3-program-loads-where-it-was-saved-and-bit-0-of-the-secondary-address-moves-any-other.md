# 1049. A tape's type $03 program loads where it was saved, and bit 0 of the secondary address moves any other

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1005

## Context

- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), by which
  programs on tape use the published Datassette format, has `LOAD` with secondary address 0 load to the caller's address
  whatever the header's type, and with 1 to the header's. It says nothing of 2 and above.
- [Issue #112][issue-112] has the record's readings checked against published descriptions, and has a tape from another
  C64 load here and a tape that `SAVE` wrote load there.
  [ADR-1048](1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md), by which the tape's
  messages and its search follow the official KERNAL, settles the name, the search, its end and the length of a name. It
  leaves where a program loads as ADR-1005 has it.
- A program of type `$03`, which `SAVE` writes with secondary address 1 or 3, always loads where it was saved, also
  without a secondary address: Sheldon Leemon, [*Mapping the Commodore 64 & 64C*][mapping], location 828; Jim
  Butterfield's [answer][butterfield] in COMPUTE!, issue 46; and C64-Wiki's [Datassette Encoding][wiki].
- Bit 0 of the secondary address is what sends a program of type `$01` there: 16 counts as 0 (Raeto Collin West,
  [*Programming the Commodore 64*][west], revised edition, page 466).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, differs with itself. Its KERNAL
  `LOAD` loads to the caller's address with secondary address 0 (page 286), and `SAVE` with 1 has the KERNAL load the
  tape later where the program is, "instead of the normal 2048 location" (page 82).

## Decision

A tape's header and bit 0 of the secondary address say where a program loads, for `LOAD` and `VERIFY` alike:

1. A program of type `$03` loads to the header's address, whatever the secondary address.
2. A program of type `$01` loads to the header's address when bit 0 of the secondary address is set, and otherwise to
   the address in `.X` and `.Y`.
3. A program that the search passes changes nothing of this for the next one: `load_tape` keeps the caller's address in
   `$C1/$C2`, which only `SAVE` uses besides.

This replaces the last two sentences of item 3 of ADR-1005, by which `LOAD` on the tape follows the Guide's page 286.
On the serial bus the address stays as [kernal.md](../designs/own-roms/kernal.md#load-and-save) gives it.

## Options considered

- **The caller's address for a type `$03` with secondary address 0,** by the Guide's page 286. A machine-code program
  that a tape's author saved with `,1,1` and loads with a plain `LOAD` then lands at the start of BASIC and doesn't run.
  Rejected.
- **The header's address for a type `$01` with any secondary address but 0.** West says in terms that 16 counts as 0,
  and no source read says otherwise. Rejected.

## Consequences

- After a plain `LOAD` of a machine-code program BASIC's pointers stand behind it, as after a `LOAD` with `,8,1`, so a
  `NEW` comes before the next line that needs memory.
- `tape_read_header` fills the 105 bytes of its lease, `load_tape` and `tape_pause` take 128 of the 132 in `tape_load`,
  and `tape_target`, which puts the caller's address back, stands in `tape_file`, with 260 of 270. No lease's size
  changes.
- A tape with the pulses, leaders, gaps and silence that [SID Preservation][sid] gives a C64's loads, on the test
  machine and on VICE. A C64 reads two kinds of tape that `LOAD` here doesn't: one that runs more than about 11 percent
  fast or slow, since item 4 of ADR-1005 corrects no speed, and one whose two copies are each damaged in other bytes,
  since item 3 doesn't merge them. SID Preservation and the wiki describe the first, and [Simon's guide][simon] to the
  tape format, page 5, and West, page 475, the second.
- What `SAVE` writes is held against the descriptions, on the test machine and on VICE. No Commodore ROM has read it.

## References

- [Issue #112][issue-112]. The descriptions were read on 2026-12-28.
- `load_tape`, `tape_read_header` and `tape_target` in `roms/kernal/tape.asm`,
  [kernal.md](../designs/own-roms/kernal.md#the-tape), and the tests in `tools/roms-kernal-tape-load.test.mjs`.

[butterfield]: https://www.atarimagazines.com/compute/issue46/005_1_READERS_FEEDRACK_64_Tape_LOADs_With_Supermon.php
[issue-112]: https://github.com/NCodeGroup/c64-roms/issues/112
[mapping]: https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt
[sid]: https://sidpreservation.6581.org/tape-format/
[simon]: https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf
[west]: https://archive.org/details/computes-programming-the-commodore-64-the-definitive-guide-revised-edition
[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
