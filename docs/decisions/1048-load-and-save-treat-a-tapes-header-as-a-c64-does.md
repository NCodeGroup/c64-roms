# 1048. LOAD and SAVE treat a tape's header as a C64 does

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1005

## Context

- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which has
  programs on tape use the published Datassette format, makes readings of its own where its two sources are silent or
  differ: how a name matches, and which error the end of the tape gives. [Issue #112][issue-112] has them checked
  against published descriptions, and has a tape from another C64 load here and a tape that `SAVE` wrote load there.
- Five descriptions, read on 2026-12-28, say what a C64 does with a tape's header: Raeto Collin West's
  [*Programming the Commodore 64*][west], revised edition, Sheldon Leemon's [*Mapping the Commodore 64 & 64C*][mapping],
  C64-Wiki's [Datassette Encoding][wiki], [Simon's guide][simon] to the tape format, which vouches for the VIC-20, and
  Jim Butterfield's [answer][butterfield] in COMPUTE!, issue 46.

  | Question | What they say | ADR-1005 |
  | --- | --- | --- |
  | Which name matches | One that begins with the name asked for: `LOAD "CH"` loads `CHESS` (West, page 466). `LOAD` checks the first 16 characters (West, page 467) | The same |
  | How long a name is on the tape | Up to 187 characters are saved (Leemon, location 183; West, page 467; Simon's guide, page 3; the wiki) | 16 |
  | Where a program of type `$03` loads | Always where it was saved, also without a secondary address (Leemon, location 828; Butterfield; the wiki) | At the caller's address with secondary address 0 |
  | Which secondary addresses force that for type `$01` | Those with bit 0 set: 16 counts as 0 (West, page 466) | Not said for 2 and above |
  | What the end of the tape gives | `?DEVICE NOT PRESENT`, "which should be ?END OF TAPE" (West, pages 466, 69 and 70; the wiki; Simon's guide, page 6, which adds that `ST` isn't set) | Error 4 and bit 7 of the status |
  | What a search passes | Blocks of a type other than 1, 3, 4 and 5 are skipped, and 5 alone says not to search on (West, page 475; Leemon, location 828) | A data file ends the search |

- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, differs with itself. Its list of
  messages gives FILE NOT FOUND for an end-of-tape marker (page 400), and `OPEN` has the marker lead to
  `?DEVICE NOT PRESENT` (page 66). Its KERNAL `LOAD` loads to the caller's address with secondary address 0 (page 286),
  and `SAVE` with 1 has the KERNAL load the tape later where the program is, "instead of the normal 2048 location"
  (page 82). `LOAD` with no name reads "the next program file on the tape" (page 59).

## Decision

Where the descriptions of a C64 agree, `LOAD`, `VERIFY` and `SAVE` on tape do what they say. This changes ADR-1005
where its item 2 gives a header 16 characters of name, and where its item 3 loads to the caller's address with
secondary address 0 whatever the type and has a data file end the search as an end-of-tape header does, with error 4
and bit 7 of the status. The rest of ADR-1005 holds.

1. **The name.** `LOAD` and `VERIFY` match as item 3 of ADR-1005 says: the header's name begins with the characters
   asked for, 16 at most. `SAVE` writes the name's first 187 characters, which fill the header's 192 bytes, with spaces
   behind a shorter one.
2. **The address.** A program of type `$03` loads to the header's address, whatever the secondary address. One of type
   `$01` does when bit 0 of the secondary address is set, and otherwise loads to the address in `.X` and `.Y`.
3. **The search** passes every block whose type is not `$01`, `$03` or `$05`: a data file's header, its blocks, which
   are 192 bytes as a header is, and a type that no description names. A block whose two copies fail still ends it.
4. **The end of the tape,** a header of type `$05`, ends the search with error 5, DEVICE NOT PRESENT, and the status 0.

## Options considered

- **Error 4, by the Guide's list of messages.** The list says what a message is for. West, the wiki and Simon's guide
  say what the machine prints, and West's entry for FILE NOT FOUND says that a tape gives the other one. Rejected.
- **Bit 7 of the status beside error 5,** which the Guide's table on page 85 calls "end of tape". Simon's guide, the one
  description of this case, says that the error comes instead of the status. Rejected.
- **The caller's address for a type `$03` with secondary address 0,** by the Guide's page 286. A machine-code program
  that a tape's author saved with `,1,1` and loads with a plain `LOAD` then lands at the start of BASIC and doesn't run.
  Rejected.
- **16 characters of name.** A program that keeps bytes behind the name, for which Simon's guide and Leemon give the
  room, then finds spaces there after `SAVE`. Rejected.

## Consequences

- After a plain `LOAD` of a machine-code program BASIC's pointers stand behind it, as after a `LOAD` with `,8,1`, so a
  `NEW` comes before the next line that needs memory.
- A program behind a data file loads. A data file's block whose two copies are damaged ends the search with
  `?LOAD ERROR`.
- A C64 reads two kinds of tape that `LOAD` here doesn't: one that runs more than about 11 percent fast or slow, since
  item 4 of ADR-1005 corrects no speed, and one whose two copies are each damaged in other bytes, since item 3 doesn't
  merge them. [SID Preservation][sid] and the wiki describe the first, and Simon's guide, page 5, and West, page 475,
  the second.
- What `SAVE` writes is held against the descriptions, on the test machine and on VICE. No Commodore ROM has read it.

## References

- [Issue #112][issue-112].
- `tape_save`, `load_tape` and `tape_read_header` in `roms/kernal/tape.asm`,
  [kernal.md](../designs/own-roms/kernal.md#the-tape), and the tests in `tools/roms-kernal-tape-load.test.mjs` and
  `tools/roms-kernal-tape.test.mjs`.

[butterfield]: https://www.atarimagazines.com/compute/issue46/005_1_READERS_FEEDRACK_64_Tape_LOADs_With_Supermon.php
[issue-112]: https://github.com/NCodeGroup/c64-roms/issues/112
[mapping]: https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt
[sid]: https://sidpreservation.6581.org/tape-format/
[simon]: https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf
[west]: https://archive.org/details/computes-programming-the-commodore-64-the-definitive-guide-revised-edition
[wiki]: https://www.c64-wiki.com/wiki/Datassette_Encoding
