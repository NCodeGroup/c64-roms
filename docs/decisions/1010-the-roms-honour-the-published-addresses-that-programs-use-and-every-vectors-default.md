# 1010. The ROMs honour the published addresses that programs use and every vector's default

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- Programs reach the ROMs by address. [Phase 3 of the design](../designs/own-roms.md#rollout-and-phases) puts
  BASIC's and the KERNAL's documented entry points at their published addresses and every vector's default at the
  published one, and [epic #12](https://github.com/NCodeGroup/c64-roms/issues/12) carries it out.
- Two published maps list locations in the ROMs: chapters 5 and 7 of Sheldon Leemon's *Mapping the Commodore 64*
  (COMPUTE! Books, 1984) and Appendix C of Jim Butterfield's *Machine Language for the Commodore* (Revised and Expanded
  Edition, Brady, 1986). The research on #91 lists 442 addresses from the maps and the programs it read first, 248 in
  BASIC (`$A000`-`$E460`) and 194 in the KERNAL (`$E4AD`-`$FFFF`).
- In that list, programs, articles and XC=BASIC's runtime are shown using 86 addresses. With `$FD15`, `RESTOR`'s own
  address, that makes 87: 74 called or jumped to, `$FD15` among them, and 13 tables or constants that a listing reads.
  Five of the 87 hold in the ROMs (`$A002`, `$E544`, `$EA31`, `$EA81`, `$FCE2`); 82 don't. The other 355 are 22 vector
  addresses and defaults, 28 targets of the jump table's entries, and addresses that the list takes from a map alone,
  261 locations and 44 tables or texts.
- Both maps advise programs to use the jump table. Leemon's introduction to chapter 7 says that direct jumps into the
  ROM may fail with later Kernals, which is why Commodore provides the table. Butterfield's appendix ends its
  warning with "Stick with the kernal jump table". The table's entries keep their addresses
  ([kernal.md](../designs/own-roms/kernal.md#the-jump-table)), so a program that follows the advice works.
- The evidence for the 87 is uneven. 16 rest on a single source: `$A447`, `$A462`, `$A486`, `$A659`, `$A6EF`, `$A6F3`,
  `$AB47`, `$AD8D`, `$B9D6`, `$B9DB`, `$B9E0`, `$BDB8`, `$BDBD`, `$BFE8`, `$EA7E` and `$EA81`. No program is shown
  calling `$FD15`, `RESTOR`'s own address, which the maps and the jump table place; its only hit in the programs and
  articles is a hex-to-decimal example. The sources are scans read as text, so a digit can be wrong where only one
  source gives it: `$E268` and `$E8D1` are misprints, and the sources give some routines two addresses, such as `$B79B`
  and `$B79E`, or `$BBC7` and `$BBD4`.
- The 87 is not complete. The same articles and books use 21 more addresses: `$A09E`, `$A533`, `$A579`, `$A65E`,
  `$A7E7`, `$AB7E`, `$AD9E`, `$AE8D`, `$AEFA`, `$B3A2`, `$B6A3`, `$B7A1`, `$BC44`, `$BC9B`, `$E0F9`, `$E1C1`, `$E1CC`,
  `$E2EA`, `$EAE0`, `$EBC2` and `$F5C1`. Leemon's *Mapping the Commodore 64* prints a type-in program, "64word", on
  pages 59 to 61 that enters `$EAE0` and builds the pointers `$EBC2` and `$A09E`, and the *Commodore Network Magazine*'s
  list of constants has the constant 0.25 at `$E2EA`, whose digits the scan garbles. `$AB7E`, `$E1C1` and `$E1CC` are in
  neither map's tables. The search that found them was a pattern search of the articles and page images, not a sweep of
  every source.
- A few addresses lie inside a routine and are known only by how an article uses them: `$A447` and `$A462` (a
  program prints its own error message through BASIC's error routine), `$A486` (a program runs a line it left at
  `$0200`), `$A659` (a program runs the program in memory).
- No Commodore ROM image, listing or disassembly is read for any of this
  ([provenance](../designs/own-roms.md#provenance)), so the evidence is what the books, the articles, the programs
  and XC=BASIC (MIT License) publish.

## Decision

Besides the jump table, the hardware vectors and the anchors that [kernal.md](../designs/own-roms/kernal.md#layout)
holds, the ROMs honour three groups of addresses and no others. Each has a row in `docs/designs/own-roms/addresses.md`
and a test that finds the routine, the constant or the vector's default there.

1. **The 87: the 86 addresses that a permitted source shows a program using, and `$FD15`.** The 82 that don't hold are
   placed by the stories of epic #12: #93 places 4 (the KERNAL's direct entry points), #94 31 (the arithmetic and the
   constants), #95 12 (the functions), #96 13 (the main loop, the errors and `LIST`) and #97 22 (printing, expressions,
   variables and parameters).
2. **Every vector's published default.** #93 writes the KERNAL's through `RESTOR`, #96 BASIC's `$0300` to `$0308`
   and #97 its `$030A`, `$0311`, `$0003` and `$0005`. Which default a vector takes where the maps differ, and a
   vector the ROMs don't have, is for the records of #107.
3. **The 21 further addresses above.** Two more stories place them: one for 15 of them, `$A09E` and `$E2EA` among them,
   after #97, since they lie among or beside the routines #94 to #97 place, and one for the other six, `$E0F9`, `$E1C1`,
   `$E1CC`, `$EAE0`, `$EBC2` and `$F5C1`, after #107, whose region map says where the keyboard, the I/O statements and
   the filename printer go.

How an address is judged, whether it is known or reported later:

- An address counts when a permitted source shows a program using it: a listing or a passage in a book or an article
  that calls, jumps to, reads or tells programs to use it, a program, or XC=BASIC's source. A permitted source is a
  published one; a Commodore ROM listing is never one. One source suffices, and a map's entry alone doesn't count.
- For an address inside a routine, the address is the point where the source's program enters. Its row says what the
  program sets up before it and what it expects after.
- The story that places an address opens the source's page, not only its text, before a test rests on it, and
  records the page.
- `$FD15` is the one exception. It is taken without a program shown using it, because `RESTOR`'s own address is
  placed by #93 and a test calls it.
- An address reported later is judged by the same rule. When a permitted source shows a program using it, a story
  adds its row to `addresses.md` and places it, in the story that places the routines next to it; when none does,
  the row says why it isn't taken. Only a change to the rule needs another record.
- The jump table's other 28 targets and the maps' remaining addresses get no place of their own: no program is shown
  using them, and both maps point programs to the jump table. `addresses.md` gives each of those groups its reason.
- The anchors that [kernal.md](../designs/own-roms/kernal.md#layout) holds stay, among them `$EA87`, `$F6BC`, `$FEBC`,
  `$FF5B` and `$FF80`, whichever group an address belongs to.

## Options considered

- **The 82 and every vector's default only:** the smallest set, but the same articles use 21 more addresses that fail
  the moment a program jumps to one, and the rule would leave their programs unserved.
- **Also the jump table's targets:** 28 more addresses that no program is shown calling and that both maps advise
  against calling. They lie from `$E4AD` up, in the KERNAL, where each would pin a routine in place.
- **Every address the research lists:** all 442, among them two addresses for one routine. It adds four BASIC stretches
  that are too long, 12 bytes in all, which
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) names,
  for addresses that no program is shown using.
- **Drop the 16 single-source rows:** each is a program's own use, and an address a program uses is the one the
  ROMs must hold. The page check before a test rests on it answers the doubt about an OCR digit.

## Consequences

- #91 writes `addresses.md` from the records of #106 and #107, with a name, a source and a story for each address,
  and #92 turns its rows into tests. Neither decides which addresses count.
- 82 routines, constants and entry points move to their published addresses, at the cost of the padding in BASIC and
  of the stubs that
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) allows.
- A program that jumps to an address no group holds finds other code there. `addresses.md` names each such address
  and its reason, so the difference is documented.
- `$FD15` rests on the maps alone. A later record can drop it when no program is shown using it and #93's test
  has no other use for it.
- Three of the BASIC addresses among the 21, `$A533`, `$A579` and `$B7A1`, lie inside stretches that ADR-1011 shortens.
  The story that places them checks each against that record's measurements.

## References

- [Issue #106](https://github.com/NCodeGroup/c64-roms/issues/106), which asks for this record, and
  [#91](https://github.com/NCodeGroup/c64-roms/issues/91), [#107](https://github.com/NCodeGroup/c64-roms/issues/107),
  [#93](https://github.com/NCodeGroup/c64-roms/issues/93), [#94](https://github.com/NCodeGroup/c64-roms/issues/94),
  [#95](https://github.com/NCodeGroup/c64-roms/issues/95), [#96](https://github.com/NCodeGroup/c64-roms/issues/96)
  and [#97](https://github.com/NCodeGroup/c64-roms/issues/97), which place the addresses.
- The research on #91, read on 2026-12-22:
  [the notes](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7936773458),
  [the layout as built](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369007) and
  [the facts checked against the sources](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369399).
- [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), which bars any
  Commodore ROM listing, and [docs/designs/own-roms.md](../designs/own-roms.md) with its annexes
  [basic.md](../designs/own-roms/basic.md#layout) and [kernal.md](../designs/own-roms/kernal.md#layout).
- The maps, read on 2026-12-22: Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), chapters 5 and 7,
  <https://archive.org/details/Compute_s_Mapping_the_Commodore_64>, and *Mapping the Commodore 64 and 64C*
  (COMPUTE!, 1987), <https://archive.org/details/Compute_s_Mapping_the_64_and_64C>; Jim Butterfield, *Machine
  Language for the Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C,
  <https://archive.org/details/Machine_Language_for_the_Commodore_Revised_and_Expanded_Edition>.
- The programs and articles that show the addresses used, read on 2026-12-22, at <https://archive.org/details/> and
  the name after it:
  Sheldon Leemon, "Adding New Keywords to BASIC", *COMPUTE!'s Second Book of Commodore 64* (1984),
  `COMPUTES_Second_Book_of_Commodore_64_1984_COMPUTE_Publications`; Neil Boyle, "Improving the SYS Command", *The
  Transactor* 7:01 (July 1986), `transactor-magazines-v7-i01`; Mark Greenshields, *40 Best Machine Code Routines for
  the 64* (Duckworth, 1984), `40_Best_Machine_Code_Routines_for_C64_1984_Duckworth`; Nick Hampshire, "Build a Better
  Basic", *Your Commodore* issue 17, `17-your-commodore-magazine`; a BASIC extension in *Your Commodore* issue 16,
  `Your_Commodore_Magazine_16`; Volker Sasse, *Compiler Design and Implementation for the C-64 & C-128* (Abacus,
  1985), `compiler-design-and-implementation-64-and-128`; *Commodore Network Magazine* (Australia) 5:2 (February 1996),
  `commodore-network-magazine-australia-vol-5-no-2-feb-96`; *COMPUTE!'s Machine Language Routines for the Commodore
  64*, `Compute_s_Machine_Language_Routines_for_the_Commodore_64`; the *Commodore 64 Programmer's Reference Guide*
  (Commodore, 1982), `c64-programmer-ref`.
- XC=BASIC 2, `neilsf/XC-BASIC` on GitHub at commit `c66766fca90dc36ba684c88858c698e259bea719`, and XC=BASIC 3,
  `neilsf/xc-basic3` at commit `a64e4c12161b7548bcda9ce1e6ae7b8ffcf076fc`, both under the MIT License.
