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
| `$A002` | warm start vector | `jmp ($A002)` through the word at the address (X3 `lib/sys/sys.asm:173`) | L ch5; used: X3 | holds now | placed |
| `$A437` | `ERROR` | `JMP $A437` with X = error number (Y, T); A reaches it only as `ERROR+16` (`$A447`) | L ch5; B p231; used: Y, A | #96 | to place |
| `$A447` | `ERROR+16` (A) | Set `$22`/`$23` to own message (last letter has bit 7 set), then `JMP ERROR+16`; enters inside `ERROR`, nothing else set up | A; used: A; single source | #96 | to place |
| `$A462` | print "IN" (Y listing comment) | After own message printed (`JSR $AB1E`, A = low, Y = high), `JMP $A462`; enters mid-routine | article only; used: Y; single source | #96 | to place |
| `$A474` | `READY` | `JMP $A474` (W) | L ch5; B p231; used: W | #96 | to place |
| `$A483` | `IMAIN` default | Target stored in vector `$0302`; A has it as an equate only, W POKEs 131,164 into `$0300`; no JSR or JMP seen | A (+L for the vector defaults); used: A | #96 | to place |
| `$A486` | "EXEC IT" entry (W) | Zero-terminated line at `$0200`, X = `$FF`, Y = `$01`, `JMP $A486`; `$0302` set to own label for the return | article only; used: W; single source | #96 | to place |
| `$A57C` | `ICRNCH` default (`CRNCH` in A) | `JSR` it to tokenise the line at `$0200` (A) | A (+L for the vector defaults); used: A | #96 | to place |
| `$A659` | routine called before `$A7AE` (W) | Program in memory after LOAD, no registers set: `JSR $A659`, `JMP $A7AE`; enters mid-routine | article only; used: W; single source | #96 | to place |
| `$A6EF` | `PRIT4` (A) | `JMP PRIT4` in a `$0306` hook after the last keyword letter: A = letter, `$49` = saved index (inferred) | A; used: A; single source | #96 | to place |
| `$A6F3` | `PLOOP` (A) | `JMP PLOOP` from `PRINT1` in a `$0306` hook for a non-token: A = character, Y = line index as LIST left it (inferred) | A; used: A; single source | #96 | to place |
| `$A71A` | `IQPLOP` default | `JMP` to it from a `$0306` hook to use the old detokeniser (A calls it `QPLOP`) | A (+L for the vector defaults); used: A | #96 | to place |
| `$A7AE` | `NEWSTT` | `JMP $A7AE` after a statement (A, W, T); W prose misprints decimal 42946 | L ch5; used: W, A | #96 | to place |
| `$A7E4` | `GONE` | Not said by the sources (`$0308` default); A ends its hook with `JMP GONE+3` (`$A7E7`) instead | L ch5; used: A; B has execute-statement at `$A7ED` | #96 | to place |
| `$AAA0` | `PRINT` | `JSR` CHRGET (`$0073`) first, then `JMP $AAA0` (T) | L ch5; B p232; used: T | #97 | to place |
| `$AB1E` | `STROUT` | `JSR $AB1E`, A = low, Y = high of the zero-terminated string | L ch5; used: Y, S | #97 | to place |
| `$AB47` | `OUTDO` (A) | `JSR OUTDO`, character in A; Y kept; A's loop relies on Z clear on return | A; used: A; single source | #97 | to place |
| `$AD8A` | `FRMNUM` | `JSR $AD8A` evaluates a numeric expression, result in FAC1; B prints `$AD78` for the type check | L ch5; used: A, G | #97 | to place |
| `$AD8D` | `CHKNUM` (A) | `JMP CHKNUM` ending a function hook, with `$0D` = 0 set earlier; B prints `$AD78` | A; used: A; single source | #97 | to place |
| `$AE86` | `IEVAL` default | `JMP` (A); but A jumps to `$AE8D` (`EVAL+7`), not to this address | A (+L for the vector defaults); used: A | #97 | to place |
| `$AEA8` | `PIVAL` | Data: pi constant, read by a program; N lists `$AEA8: PI` | L ch5; B p232; used: N | #97 | to place |
| `$AEF1` | `PARCHK` | `JSR $AEF1` evaluates an expression in parentheses | L ch5; B p232; used: Y, A | #97 | to place |
| `$AEF7` | `CHKCLS` | `JSR $AEF7` requires ")" | L ch5; B p232; used: Y | #97 | to place |
| `$AEFD` | check and skip comma | `JSR $AEFD`; SYNTAX ERROR if no comma; T leaves TXTPTR at the next comma; L and B have `$AEFF` instead | G p.25-26; T p.62-63; used: G | #97 | to place |
| `$AF08` | `SNERR` | `JMP $AF08` raises SYNTAX ERROR (Y, W) | L ch5; B p232; used: Y | #97 | to place |
| `$B08B` | `PTRGET` | `JSR $B08B` finds or creates a variable (Y) | L ch5; B p233; used: Y | #97 | to place |
| `$B1A5` | `N32768` | Data: constant -32768 (B: value 32768), read by a program; N lists `$B1A5: 32768` | L ch5; B p233; used: N | #97 | to place |
| `$B1AA` | FAC1 to signed 16-bit (`ADRAY1` target) | `JSR $B1AA`: out A = high, Y = low, also `$64`/`$65` | L ch5; used: N, L says programs may use it | #97 | to place |
| `$B1BF` | `AYINT` | `JSR $B1BF`: `$64` = high, `$65` = low; ILLEGAL QUANTITY outside -32768..32767 | L ch5; used: Y, X2 | #97 | to place |
| `$B391` | `GIVAYF` | `JSR` or `JMP $B391`: A = high, Y = low, signed 16-bit into FAC1 | L ch5; B p233; used: Y, W, L says programs may use it, X2 | #97 | to place |
