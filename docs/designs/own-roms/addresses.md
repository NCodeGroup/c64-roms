# C64 ROMs: the Published Addresses

An annex of [the ROMs' design](../own-roms.md). It lists the addresses the ROMs honour, for each one how a program
calls it, where that is known from and which story places it, and it gives every address no record takes its reason.
It decides nothing: the decision records say which addresses count (ADR-1010) and where each one goes (ADR-1011 to
ADR-1015), and [their index](../../decisions/README.md) names each. The stories of epic
[#12](https://github.com/NCodeGroup/c64-roms/issues/12), phase 3 of the design, place the addresses. A row that
differs from those records is wrong.

## How to Read

- Numbers with `$` are hexadecimal. The first cell of every row is an address in a code span and the last is its
  State, so a check reads the tables without parsing their prose.
- **Story** is the story that places the address, or `holds now` for an address the ROMs already hold. A vector's row
  names the story that writes its default.
- **State** is `placed` where the built ROMs hold the address or default today, and `to place` where the story named
  in the row places it. A story changes the State of its rows when it lands.
- **Source** gives the tags below that publish the address, then `used:` and the tags of the programs, articles and
  libraries shown using it. `single source` marks an address that one source alone shows, and `in no map` one that
  neither map lists. A scan can misread a digit, so a story opens the source's page before a test rests on a row.
- **How a program calls it** is what the sources say: `JSR` or `JMP`, the registers and the zero-page cells. Where they
  say nothing, the cell says `not said by the sources`. For an address inside a routine, it says what the program sets
  up before and expects after.

## Sources

- **L**: Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), `L ch5` its chapter on BASIC and `L ch7`
  its chapter on the KERNAL; **L87**: its 1987 edition, *Mapping the Commodore 64 and 64C*.
- **B**: Jim Butterfield, *Machine Language for the Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C
  and p. 196, with `B p231` for a page; **M83**: his *VIC 20 / Commodore 64 Memory Map* sheet of 1983.
- **PRG**: *Commodore 64 Programmer's Reference Guide* (Commodore, 1982).
- **A**: Sheldon Leemon, "Adding New Keywords to BASIC", *COMPUTE!'s Second Book of Commodore 64* (1984).
- **T**: Neil Boyle, "Improving the SYS Command", *The Transactor* 7:01 (July 1986), pp. 62 to 63.
- **G**: Mark Greenshields, *40 Best Machine Code Routines for the 64* (Duckworth, 1984), pp. 25 to 26.
- **S**: Volker Sasse, *Compiler Design and Implementation for the C-64 & C-128* (Abacus, 1985).
- **W**: the articles of *Your Commodore* issue 17, among them "Build a Better Basic".
- **Y**: the BASIC extension article, with its box of BASIC ROM calls, in *Your Commodore* issue 16.
- **N**: *Commodore Network Magazine* (Australia) 5:2 (February 1996).
- **M**: *COMPUTE!'s Machine Language Routines for the Commodore 64*.
- **X2**, **X3**: the runtime libraries of XC=BASIC 2 and 3, under the MIT License, in
  [XC=BASIC's Runtime](#xcbasics-runtime).

The archive.org addresses of the books and magazines are in the references of ADR-1010.

## The 87 Addresses Programs Use

The 86 addresses a permitted source shows a program using, and `$FD15`, `RESTOR`'s own address. Five hold now:
`$A002`, `$E544`, `$EA31`, `$EA81` and `$FCE2`. #93 places 4, #94 31, #95 12, #96 13 and #97 22.

| Address | Name | How a program calls it | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
