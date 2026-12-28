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
  in the row places it. A story changes the State of its rows when it lands, here and in `tools/addresses.mjs`.
- **Source** gives the tags below that publish the address, then `used:` and the tags of the programs, articles and
  libraries shown using it. `single source` marks an address that one source alone shows, and `in no map` one that
  neither map lists. A scan can misread a digit, so a story opens the source's page before a test rests on a row.
- **How a program calls it** is what the sources say: `JSR` or `JMP`, the registers and the zero-page cells. Where they
  say nothing, the cell says `not said by the sources`. For an address inside a routine, it says what the program sets
  up before and expects after.

`tools/addresses.mjs` holds the rows of the first four tables below as data: the address, the name, the story and the
State, a vector's default, and the label that stands at the address or that the story puts there. An address's label
is `null` while no label of the ROMs names the place, and the story that places the row gives it one: the routine's,
or the stub's where a stub stands there. A vector's row carries a label only where its default has no address row.
`tools/addresses.test.mjs` fails when:

- the data and this annex differ;
- the label of a placed row is missing, or stands at another address;
- a placed vector doesn't hold its default after a reset, or a KERNAL vector after `RESTOR`;
- the label of an address still `to place` stands at that address, or a vector still `to place` holds its default.

## Sources

- **L**: Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), `L ch5` its chapter on BASIC and `L ch7`
  its chapter on the KERNAL; **L87**: its 1987 edition, *Mapping the Commodore 64 and 64C*.
- **B**: Jim Butterfield, *Machine Language for the Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C
  and p. 196, with `B p231` for a page; **M83**: his *VIC 20 / Commodore 64 Memory Map* sheet of 1983.
- **PRG**: *Commodore 64 Programmer's Reference Guide* (Commodore, 1982).
- **A**: Sheldon Leemon, "Adding New Keywords to BASIC", *COMPUTE!'s Second Book of Commodore 64* (1984).
- **T**: Neil Boyle, "Improving the SYS Command", *The Transactor* 7:01 (July 1986), pp. 63 to 65.
- **G**: Mark Greenshields, *40 Best Machine Code Routines for the 64* (Duckworth, 1984), pp. 25 to 26.
- **S**: Volker Sasse, *Compiler Design and Implementation for the C-64 & C-128* (Abacus, 1985).
- **W**: the articles of *Your Commodore* issue 17, among them "Build a Better Basic".
- **Y**: the BASIC extension article, with its box of BASIC ROM calls, in *Your Commodore* issue 16.
- **N**: *Commodore Network Magazine* (Australia) 5:2 (February 1996).
- **M**: *COMPUTE!'s Machine Language Routines for the Commodore 64*.
- **X2**, **X3**: the runtime libraries of XC=BASIC 2 and 3, under the MIT License, in
  [XC=BASIC's Runtime](#xcbasics-runtime).

The archive.org addresses of the books and magazines are in the references of ADR-1010.

The rows cite these decision records by their numbers, some with an item:

- [ADR-1010](../../decisions/1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md):
  The ROMs honour the published addresses that programs use and every vector's default.
- [ADR-1011](../../decisions/1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md):
  A routine starts at its published address and BASIC's six long stretches are shortened.
- [ADR-1012](../../decisions/1012-the-roms-drop-microsofts-hidden-message.md):
  The ROMs drop Microsoft's hidden message.
- [ADR-1013](../../decisions/1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md):
  BASIC's ROM ends with `SQR` at `$BF71` and a jump to `STOLD`, and the KERNAL's ROM begins with `STOLD`.
- [ADR-1014](../../decisions/1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md):
  Every vector takes its published default, Butterfield's where the maps differ, and `$028F` gets a vector.
- [ADR-1015](../../decisions/1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md):
  The KERNAL's regions hold the published addresses and add up to 8192 bytes.

## The 87 Addresses Programs Use

The 86 addresses a permitted source shows a program using, and `$FD15`, `RESTOR`'s own address. All 87 are placed: the
31 of #94, `$B850` to `$BF11`, the 12 of #95, `$BF71` to `$E30E`, the 13 of #96, `$A437` to `$A7E4`, the 22 of #97,
`$AAA0` to `$B80D`, and `$A002`, `$E544`, `$E566`, `$E716`, `$EA31`, `$EA7E`, `$EA81`, `$FCE2` and `$FD15`.

The pages behind #94's rows were read as images on 2026-12-22: N pages 32 and 34, S pages 254, 255, 258, 261 and 262,
and T page 64. The calls of `$BC49` rest on the scanned text of A and Y, and those of `$B853` and `$BC39` on X2's
source. N sets `$6F` with an `ORA` of `$66` and `$6E`, which is right unless both numbers are negative: the routines
need the signs' exclusive OR there.

Those behind #95's rows were read as images on 2026-12-22 too: S pages 254, 255 and 268, N pages 32 and 34, and G pages
26 and 135. G's `MSAVE`, page 135, is called as `SYS 16384,"name",device,1,start,finish+1` and shows the calls around
`$E1D4`.

Those behind #96's rows were read as images on 2026-12-23: A pages 203, 204, 206 and 207, W pages 13 and 65, and Y page
66. A's page 198 rests on its scanned text, and so does G's page 86, whose "Old" uses `$A533` and `$A65E`. At
`$A447`, A's listing holds the high byte of the message's address in A, which its text doesn't ask for. At `$A462`, Y's
messages, such as `?ARRAY NOT FOUND`, don't hold the word `ERROR`, which BASIC prints before the line. A program enters
`$A65E` as `CLR` does, with the zero flag set at the statement's end; with the flag clear, as at the end of "Old", it
returns at once.

Those behind #97's rows were read as images on 2026-12-23: A pages 200, 204, 205 and 206, G page 26, N pages 32 and
34, S pages 177, 248, 255 and 260, T pages 63 and 64, W pages 9, 62 and 65, and Y pages 60, 65 and 66. `$B79B` rests on
L and on ADR-1011. `$B1AA` and `$B1BF` take -32768 to 32767, both ends included, as T says.

The row of `$BC44` says where the integer is. `FLOATS`, Microsoft's routine at that address
(`roms/basic/basic.asm`), also takes the number's exponent in X, so a program sets X to `$90` for the 16-bit integer.

| Address | Name | How a program calls it | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
| `$A002` | warm start vector | `jmp ($A002)` through the word at the address (X3 `lib/sys/sys.asm:173`) | L ch5; used: X3 | holds now | placed |
| `$A437` | `ERROR` | `JMP $A437` with X = error number (Y, T); A reaches it only as `ERROR+16` (`$A447`) | L ch5; B p231; used: Y, T, A | #96 | placed |
| `$A447` | `ERROR+16` (A) | Set `$22`/`$23` to own message (last letter has bit 7 set), then `JMP ERROR+16`; enters inside `ERROR`, nothing else set up | A; used: A; in no map; single source | #96 | placed |
| `$A462` | print "IN" (Y listing comment) | After own message printed (`JSR $AB1E`, A = low, Y = high), `JMP $A462`; enters mid-routine | in no map; used: Y; single source | #96 | placed |
| `$A474` | `READY` | `JMP $A474` (W) | L ch5; B p231; used: W | #96 | placed |
| `$A483` | `IMAIN` default | Target stored in vector `$0302`; A has it as an equate only, W POKEs 131,164 into `$0300`; no JSR or JMP seen | A (+L for the vector defaults); used: A, W | #96 | placed |
| `$A486` | "EXEC IT" entry (W) | Zero-terminated line at `$0200`, X = `$FF`, Y = `$01`, `JMP $A486`; `$0302` set to own label for the return | in no map; used: W; single source | #96 | placed |
| `$A57C` | `ICRNCH` default (`CRNCH` in A) | `JSR` it to tokenise the line at `$0200` (A) | A (+L for the vector defaults); used: A | #96 | placed |
| `$A659` | routine called before `$A7AE` (W) | Program in memory after LOAD, no registers set: `JSR $A659`, `JMP $A7AE`; enters mid-routine | in no map; used: W; single source | #96 | placed |
| `$A6EF` | `PRIT4` (A) | `JMP PRIT4` in a `$0306` hook after the last keyword letter: A = letter, `$49` = saved index (inferred) | A; used: A; in no map; single source | #96 | placed |
| `$A6F3` | `PLOOP` (A) | `JMP PLOOP` from `PRINT1` in a `$0306` hook for a non-token: A = character, Y = line index as LIST left it (inferred) | A; used: A; in no map; single source | #96 | placed |
| `$A71A` | `IQPLOP` default | `JMP` to it from a `$0306` hook to use the old detokeniser (A calls it `QPLOP`) | A (+L for the vector defaults); used: A | #96 | placed |
| `$A7AE` | `NEWSTT` | `JMP $A7AE` after a statement (A, W); W prose misprints decimal 42946 | L ch5; used: W, A | #96 | placed |
| `$A7E4` | `GONE` | Not said by the sources (`$0308` default); A ends its hook with `JMP GONE+3` (`$A7E7`) instead | L ch5; used: A; B has execute-statement at `$A7ED` | #96 | placed |
| `$AAA0` | `PRINT` | `JSR` CHRGET (`$0073`) first, then `JMP $AAA0` (T) | L ch5; B p232; used: T | #97 | placed |
| `$AB1E` | `STROUT` | `JSR $AB1E`, A = low, Y = high of the zero-terminated string | L ch5; B p232; used: Y, W, S | #97 | placed |
| `$AB47` | `OUTDO` (A) | `JSR OUTDO`, character in A; Y kept; A's loop relies on Z clear on return | A; used: A; in no map; single source | #97 | placed |
| `$AD8A` | `FRMNUM` | `JSR $AD8A` evaluates a numeric expression, result in FAC1; B prints `$AD78` for the type check | L ch5; used: A, G, W | #97 | placed |
| `$AD8D` | `CHKNUM` (A) | `JMP CHKNUM` ending a function hook, with `$0D` = 0 set earlier; B prints `$AD78` | A; used: A; in no map; single source | #97 | placed |
| `$AE86` | `IEVAL` default | Target stored in vector `$030A`; A does not jump to it and jumps to `$AE8D` (`EVAL+7`) instead | A (+L for the vector defaults); used: A | #97 | placed |
| `$AEA8` | `PIVAL` | Data: pi constant, read by a program; N lists `$AEA8: PI` | L ch5; B p232; used: N | #97 | placed |
| `$AEF1` | `PARCHK` | `JSR $AEF1` evaluates an expression in parentheses | L ch5; B p232; used: Y, A | #97 | placed |
| `$AEF7` | `CHKCLS` | `JSR $AEF7` requires ")" | L ch5; B p232; used: Y | #97 | placed |
| `$AEFD` | check and skip comma | `JSR $AEFD`; SYNTAX ERROR if no comma; L and B have `$AEFF` instead | G p.25-26; T p.63-65; used: G, T; in no map | #97 | placed |
| `$AF08` | `SNERR` | `JMP $AF08` raises SYNTAX ERROR (Y, W) | L ch5; B p232; used: Y, W | #97 | placed |
| `$B08B` | `PTRGET` | `JSR $B08B` finds or creates the variable at TXTPTR; out A = low, Y = high of its value (Y) | L ch5; B p233; used: Y | #97 | placed |
| `$B1A5` | `N32768` | Data: constant -32768 (B: value 32768), read by a program; N lists `$B1A5: 32768` | L ch5; B p233; used: N | #97 | placed |
| `$B1AA` | FAC1 to signed 16-bit (`ADRAY1` target) | `JSR $B1AA`: out A = high, Y = low, also `$64`/`$65` | L ch5; T p.64; used: N, T, L says programs may use it | #97 | placed |
| `$B1BF` | `AYINT` | `JSR $B1BF`: `$64` = high, `$65` = low; ILLEGAL QUANTITY outside -32768..32767 | L ch5; T p.64; used: Y, T, X2 | #97 | placed |
| `$B391` | `GIVAYF` | `JSR` or `JMP $B391`: A = high, Y = low, signed 16-bit into FAC1 | L ch5; B p233; used: Y, W, T, L says programs may use it, X2 | #97 | placed |
| `$B79B` | `GETBYTC` | out X; does `jsr CHRGET` first (ADR-1011); call form not said | L ch5; B p233; used: L says programs may use it; ADR-1011: the `jsr CHRGET` before `GETBYT` stands here | #97 | placed |
| `$B79E` | expression 0-255 into X | `JSR` after `JSR $AEFD` (T); out X, 0-255; TXTPTR at next comma | G p.25-26; T p.63-65; used: T, G; in no map; ADR-1011: `GETBYT`'s own address | #97 | placed |
| `$B7B5` | `STRVAL` (X2) | `JSR` (S); string pointer low `$22`, high `$23`, A = length; result in FAC1 | S; X2 lib/nucleus.asm:49; used: S, X2; in no map | #97 | placed |
| `$B7EB` | `GETNUM` | `JSR GETNUM` (A) reads 16-bit value, comma, byte; out `$14`/`$15` and X | L ch5; B p233; used: A, G | #97 | placed |
| `$B7F7` | `GETADR` | `JSR GETADR` (A); FAC1 in; out `$14`/`$15`, A = high, Y = low; error if not 0..65535 | L ch5; B p234; used: W, A, G | #97 | placed |
| `$B80D` | `PEEK` | address in FAC1, `JSR`, the byte in FAC1, as S says of every function in its list | L ch5; B p234; used: S | #97 | placed |
| `$B850` | `FSUB` | `JSR` (Y); A, Y point to the memory number (S: same pattern as `FADD`) | L ch5; B p234; used: Y, S | #94 | placed |
| `$B853` | `FSUBT` | `jsr FSUBT` (X2); FAC2 - FAC1; registers not said | L ch5; B p234; used: X2 | #94 | placed |
| `$B867` | `FADD` | `JSR` (Y, S); A = low, Y = high of the memory number; adds it to FAC1 | L ch5; used: Y, S | #94 | placed |
| `$B86A` | `FADDT` | `JMP` (N) with `$6F` set from `$66` and `$6E`, A = `$61`; FAC1 + FAC2 into FAC1 | L ch5; B p234; used: N, X2 | #94 | placed |
| `$B9BC` | `FONE` | data: a program reads the constant 1 (N lists `$B9BC: 1`); read form not said | L ch5; used: N | #94 | placed |
| `$B9D6` | constant SQR(0.5) | data: a program reads the constant (N's list); read form not said | L ch5 (no own entry, in its `$B9C1` table); used: N; single source | #94 | placed |
| `$B9DB` | constant SQR(2) | data: a program reads the constant (N's list); read form not said | L ch5 (no own entry, in its `$B9C1` table); used: N; single source | #94 | placed |
| `$B9E0` | constant -0.5 | data: a program reads the constant (N's list); read form not said | L ch5 (no own entry, in its `$B9C1` table); used: N; single source | #94 | placed |
| `$B9EA` | `LOG` | operand in FAC1; S lists it as the `LOG` entry; call form not said | L ch5; B p234; used: S | #94 | placed |
| `$BA28` | `FMULT` | `JSR` (Y, W, S, N); A, Y point to the memory number (S); multiplies FAC1 by it | L ch5; used: Y, W, S, N, X2 | #94 | placed |
| `$BA2B` | multiply FAC1 by FAC2 | `JMP $BA2B` (N) with `$6F` set from `$66` and `$6E`, A = `$61` | L ch5; B p234; used: N | #94 | placed |
| `$BA8C` | `CONUPK` | `JSR` (S); A, Y = pointer to the memory number, loaded into FAC2 | L ch5; B p234; used: S, X2 | #94 | placed |
| `$BAFE` | `DIV10` | `JSR $BAFE` (N); divides FAC1 by 10; registers not said | L ch5; B p234; used: N | #94 | placed |
| `$BB0F` | `FDIV` | `JSR` (S, W); A, Y point to the memory number (S); memory / FAC1 | L ch5; used: S, W, X2 | #94 | placed |
| `$BB12` | `FDIVT` | `JMP $BB12` (N) with `$6F` set from `$66` and `$6E`, A = `$61`; FAC2 / FAC1; checks division by 0 | L ch5; B p234; used: N | #94 | placed |
| `$BBA2` | `MOVFM` | `JSR` (Y, S, N); A = low, Y = high of the memory number; loads it into FAC1 | L ch5; B p234; used: Y, S, N, X2 | #94 | placed |
| `$BBD4` | FAC1 to memory | `JSR` or `JMP` (S, N); X = low, Y = high of the target; stores FAC1 there | S p.252-258; Y; used: Y, W, S, N, X2; in no map; maps print `$BBC7` | #94 | placed |
| `$BC0C` | `MOVAF` | `JSR` (N); rounds FAC1 into FAC2; registers not said | L ch5; B p234; used: N | #94 | placed |
| `$BC39` | `SGN` | operand in FAC1; X2 calls it, S lists it as the `SGN` entry; call form not said | L ch5; B p234; used: S, X2 | #94 | placed |
| `$BC3C` | A to FAC1 | `JSR $BC3C` (N); A in, FAC1 out; signed or unsigned not said by N or T | T p.64; N; used: T, N; in no map; X2 defines it and no call is found | #94 | placed |
| `$BC49` | `FLOATC` (A) | `JSR FLOATC` (A), `JMP` (Y): X = `$90`, carry set, `$62` high, `$63` low; Y zeroes `$0D`, `$0E` first | A; used: A, Y; in no map | #94 | placed |
| `$BC58` | `ABS` | operand in FAC1; X2 calls it, S lists it as the `ABS` entry; call form not said | L ch5; B p234; used: S, X2 | #94 | placed |
| `$BC5B` | `FCOMP` | `JSR $BC5B` (S); A, Y point to the memory number; out A = 0, 1 or `$FF` | L ch5; B p234; used: S, X2 | #94 | placed |
| `$BCCC` | `INT` | operand in FAC1; S lists it as the `INT` entry; call form not said | L ch5; B p234; used: S | #94 | placed |
| `$BCF3` | `FIN` | `JSR $0079`, then `JSR $BCF3` (N); `$7A`/`$7B` point to the ASCII text, which ends with a 0; out FAC1 | L ch5; B p234; used: N | #94 | placed |
| `$BDB3` | `N0999` | read as data: three constants from here (N: 99999999.9) | L ch5; used: N | #94 | placed |
| `$BDB8` | constant 999999999 | read as data; inside L's `$BDB3` entry | L ch5 (no own entry, in its `$BDB3` entry); used: N; single source; N gives 999999999, L 999,999,999.5 | #94 | placed |
| `$BDBD` | constant 1000000000 | read as data; inside L's `$BDB3` entry | L ch5 (no own entry, in its `$BDB3` entry); used: N; single source | #94 | placed |
| `$BDCD` | `LINPRT` | JSR (M, W, S); A = high, X = low | L ch5; B p234; used: W, S, M | #94 | placed |
| `$BDDD` | `FOUT` | JSR (S, X2); out pointer A,Y; buffer `$0100` | L ch5; B p234; T p.65; used: S, T, X2 | #94 | placed |
| `$BF11` | `FHALF` | read as data: constant .5 (N: 0.5) | L ch5; used: N | #94 | placed |
| `$BF71` | `SQR` | JSR (X2); SQR of FAC1; S lists it among the function entries | L ch5; B p234; used: S, X2 | #95 | placed |
| `$BF7B` | `FPWRT` | JSR (S), after `$BA8C`; FAC2 ^ FAC1 | L ch5; B p234; used: S | #95 | placed |
| `$BFE8` | constant 1 | read as data; compiled code stores a one from here (S) | in no map; used: S; single source | #95 | placed |
| `$BFED` | `EXP` | S lists it as a function entry; EXP of FAC1, ends with JMP `$E000` | L ch5; B p235; used: S | #95 | placed |
| `$E097` | `RND` | JSR (X2); argument in FAC1; S lists it as a function entry | L ch7; B p235; used: S, X2 | #95 | placed |
| `$E1D4` | LOAD/SAVE parameters | JSR after `$AEFD`, then `$AEFD` again; SETNAM/SETLFS done | L ch7; B p235; used: G | #95 | placed |
| `$E264` | `COS` | JSR (X2); COS of FAC1, radians | L ch7; B p235; used: S, N, X2 | #95 | placed |
| `$E26B` | `SIN` | JSR (X2); SIN of FAC1, radians | L ch7; B p235; used: S, N, X2; L's ch7 header misprints `$E268` | #95 | placed |
| `$E2B4` | `TAN` | JSR (X2); TAN of FAC1; S lists it as a function entry | L ch7; B p235; used: S, X2 | #95 | placed |
| `$E2E0` | `PI2` | read as data: pi/2 (N: 1.570796327), a table to `$E30D` | L ch7; used: N | #95 | placed |
| `$E2E5` | `TWOPI` | read as data: 2*pi (N: 6.28318531) | L ch7; used: N | #95 | placed |
| `$E30E` | `ATN` | JSR (X2); ATN of FAC1; S lists it as a function entry | L ch7; B p235; used: S, X2 | #95 | placed |
| `$E544` | build line table, clear screen | JSR (S) | L ch7; B p235; used: S | holds now | placed |
| `$E566` | home cursor | JMP (X3 jumps to its `KERNAL_HOME`); sets `$D3` and `$D6` to 0 | L ch7; B p235; used: X3 | #93 | placed |
| `$E716` | screen part of CHROUT | JSR (X2, 8 sites); A = character | L ch7; B p236; used: X2 | #93 | placed |
| `$EA31` | IRQ handler, `CINV` default | JMP (W); enter with A, X, Y stacked | L ch7; B p236; used: W, M | holds now | placed |
| `$EA7E` | acknowledge and leave IRQ | JMP (X3) at the end of its IRQ handler, A, X, Y stacked | X3 lib/irq/_c64.asm; used: X3; in no map; single source | #93 | placed |
| `$EA81` | register restore and RTI | JMP (X3 names it `irqexit`) | X3 lib/irq/_c64.asm; used: X3; in no map; single source | holds now | placed |
| `$FCE2` | power-on reset | SYS 64738 (PRG) | L ch7; B p238; used: PRG | holds now | placed |
| `$FD15` | `RESTOR` | RESTOR, reached by the jump `$FF8A` | L ch7; B p238; M gives it only in a hex-to-decimal example; taken without a program shown using it (ADR-1010) | #93 | placed |

## The 21 Further Addresses

The same sources use 21 more addresses, which item 3 of ADR-1010 takes. The record counts 15 of them, `$A09E` among
them, for one story, #118, and none of them needs work of its own: the built `RESLST` already stands at `$A09E`, and the
rest stand at their addresses with the routines and constants they lie among, `$BC44` and `$BC9B` with those of #94,
`$E2EA` with those of #95, `$A533`, `$A579`, `$A65E` and `$A7E7` with those of #96, and `$AB7E`, `$AD9E`, `$AE8D`,
`$AEFA`, `$B3A2`, `$B6A3` and `$B7A1` with those of #97. #119 places the other six, whose region ADR-1015 fixes.

The pages behind #119's rows were read as images on 2026-12-23: W pages 63, 64, 65 and 67, and L pages 60, 61 and 220.
W prints its own `READING` or `WRITING` through `$AB1E` before it jumps to `$F5C1`, in a program as in direct mode, so
the name is printed whatever the KERNAL's message flag `$9D` holds. Before `$E1CC` it has the file's number in A and in
`$49`; the ROMs read A.

On device 2 the KERNAL's `OPEN` and `CLOSE` return 240 with the carry set when RS-232's buffers move the top of memory,
and `$E0F9`, `$E1C1` and `$E1CC` take that as success and do for BASIC's memory what its statements do, as item 5 of
[ADR-1038](../../decisions/1038-open-and-close-return-240-when-rs-232s-buffers-move-the-top-of-memory.md)
says and [basic.md](basic.md#io-statements) describes.

| Address | Name | How a program calls it | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
| `$A09E` | `RESLST` | not called: a program builds a pointer to it (64word, L pp. 59-61) | L ch5; B p231; used: L (64word) | holds now | placed |
| `$A533` | `LINKPRG` | `JSR $A533`, then reads the link pointer in $22/$23 | L ch5; B p231; used: G | #96 | placed |
| `$A579` | `CRUNCH` | `JSR $A579` ("crunch line") | L ch5; B p231; used: W | #96 | placed |
| `$A65E` | `CLEAR` | `JMP $A65E` | L ch5; B p231; used: G | #96 | placed |
| `$A7E7` | `GONE`+3 (A) | `JMP GONE+3`: the old dispatcher after `CHRGOT` | A; used: A; in no map; single source; A uses $A7E7, not $A7E4 (L, `IGONE` default) | #96 | placed |
| `$AB7E` | `GET` entry (W) | `JSR $0079`, then `JMP $AB7E` ("perform BASIC GET"), in a running program | not in either map ($AB7B is `GET`); used: W; single source | #97 | placed |
| `$AD9E` | `FRMEVL` | `JSR $AD9E` ("get text in quotes"); T says to use it; any expression, type in $0D | L ch5; B p232; used: W, T | #97 | placed |
| `$AE8D` | `EVAL`+7 (A) | `JMP EVAL+7`: the old evaluator | A; used: A; in no map; single source; A uses $AE8D, not $AE86 (L, `IEVAL` default) | #97 | placed |
| `$AEFA` | `CHKOPN` | `JSR $AEFA` ("scan '('") | L ch5; used: Y; G and T use $AEFD (comma), a different address | #97 | placed |
| `$B3A2` | unsigned byte in Y to FAC1 | T lists it as a routine to use; Y holds the byte | T p.64; used: T; in no map; single source (T's prose list) | #97 | placed |
| `$B6A3` | `FRESTR` | `JSR $B6A3` after `JSR $AD9E`; out A = length, `$22`/`$23` = the text (W) | L ch5; B p233; used: W | #97 | placed |
| `$B7A1` | FAC1 to byte in X | T lists it as a routine to use; byte (0 to 255) comes back in X | T p.64; used: T; in no map; single source | #97 | placed |
| `$BC44` | integer in $62/$63 to FAC1 | T lists it as a routine to use; the integer is in $62/$63 | T p.64; used: T; in no map; single source; A and Y use $BC49, a different address | #94 | placed |
| `$BC9B` | `QINT` | T lists it as a routine to use; FAC1 to a 4-byte signed integer in $62-$65 | L ch5; B p234; used: T; X2 defines it, no call found | #94 | placed |
| `$E0F9` | BASIC's error-checked Kernal calls | `JMP $E0F9` ("send error") with the KERNAL's error number in A; 240 is no error and goes on as `OPEN` does | L ch7; B p235; used: W | #119 | placed |
| `$E1C1` | inside `OPEN` | `JMP $E1C1` ("OPEN") with `$B7` to `$BC` set; enters 3 bytes inside `OPEN` ($E1BE); on device 2 clears BASIC's variables | not in either map; used: W; single source | #119 | placed |
| `$E1CC` | inside `CLOSE` | `JSR $E1CC` ("close file"), A = the file's number; enters 5 bytes inside `CLOSE` ($E1C7); `MEMSIZ` follows `MEMTOP` up | not in either map; used: W; single source | #119 | placed |
| `$E2EA` | `FR4` | read as data: the constant 0.25 (N lists it) | L ch7; used: N | #95 | placed |
| `$EAE0` | decode key, store in buffer | `JMP $EAE0`: 64word ends with it (its DATA 76,224,234) | L ch7; used: L (64word, pp. 59-61); single source | #119 | placed |
| `$EBC2` | shifted table | not called: 64word builds the pointer in $F5/$F6 to it (65 bytes) | L ch7; B p236; used: L (64word) | #119 | placed |
| `$F5C1` | print filename | `JMP $F5C1` ("print filename") with the name in `$B7`, `$BB` and `$BC` | L ch7; B p237; used: W | #119 | placed |

## Addresses That Follow From the Records

The records take these addresses because a vector's default, a seam or a table stands there, whether or not a
program is shown using them.

| Address | Name | What the records say | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
| `$B1B2` | `INTIDX` | Stands 13 bytes before `AYINT` at `$B1BF`, as in the published ROM; the 8-byte routine of `$0003` ends just before it | ADR-1014 item 3; ADR-1011 | #97 | placed |
| `$B248` | `FCERR` | The published address of `FCERR`: `$0311` and `$0312` hold it after the `$4C` at `$0310` | ADR-1014 item 5; B p196 | #97 | placed |
| `$BFFD` | `jmp STOLD` | BASIC's ROM ends with `SQR` at `$BF71`, and `jmp STOLD` at `$BFFD` to `$BFFF` | ADR-1013 item 1; L names the jump | #95 | placed |
| `$E000` | `STOLD` | The KERNAL's ROM begins with `STOLD`, so `kernal.rom` begins `$85 $56 $20` | ADR-1013 item 2 | #95 | placed |
| `$E38B` | `IERROR` default | A stub with 9 bytes of room that leads to `IERROR`, `$0300`'s default | ADR-1011; ADR-1014 item 5; L p69 | #96 | placed |
| `$EB48` | `KEYLOG` default | Reads `$028D`, picks a decode table and stores its address in `$F5/$F6`; the scan decodes through `jmp ($028F)` | ADR-1014 item 2; L pp59 and 220; used: L (64word) | #119 | placed |
| `$EB81` | first decode table | 65 bytes; the second table is at `$EBC2` | ADR-1015 item 5 | #119 | placed |
| `$F13E` | `GETIN` | The default of `$032A`; a routine, or a stub that leads to it, stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F157` | `CHRIN` | The default of `$0324`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F1CA` | `CHROUT` | The default of `$0326`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F20E` | `CHKIN` | The default of `$031E`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F250` | `CHKOUT` | The default of `$0320`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F291` | `CLOSE` | The default of `$031C`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F32F` | `CLALL` | The default of `$032C`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F333` | `CLRCHN` | The default of `$0322`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F34A` | `OPEN` | The default of `$031A`; a routine or a stub stands here | ADR-1014 item 1; ADR-1015 | #93 | placed |
| `$F4A5` | `LOAD` | The default of `$0330`, Butterfield's address; a routine behind the jump table's entry | ADR-1014 item 1; B p196 | #93 | placed |
| `$F5ED` | `SAVE` | The default of `$0332`, Butterfield's address; a routine behind the jump table's entry | ADR-1014 item 1; B p196 | #93 | placed |

## Vectors

Every vector holds the default in its row, and `RESTOR` or BASIC's start-up writes it; item 6 of
ADR-1014 says no vector is left without one. `placed` here means the vector holds the published address today. The hardware
vectors at `$FFFA` are in [Held by kernal.md](#held-by-kernalmd).

| Vector | Name | Default | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
| `$0003` | `ADRAY1` | `$B1AA`, an 8-byte routine that calls `AYINT` and returns the high byte in A and the low in Y | L pp8 and 105 | #97 | placed |
| `$0005` | `ADRAY2` | `$B391` (`GIVAYF`) | L p8 | #97 | placed |
| `$028F` | `KEYLOG` | `$EB48`; the keyboard scan jumps through it | L pp59 and 220 | #93 | placed |
| `$0300` | `IERROR` | `$E38B`, a stub that leads to `IERROR` | L p69 | #96 | placed |
| `$0302` | `IMAIN` | `$A483` | L pp68 to 70 | #96 | placed |
| `$0304` | `ICRNCH` | `$A57C` | L pp68 to 70 | #96 | placed |
| `$0306` | `IQPLOP` | `$A71A` | L pp68 to 70 | #96 | placed |
| `$0308` | `IGONE` | `$A7E4` | L pp68 to 70 | #96 | placed |
| `$030A` | `IEVAL` | `$AE86` | L p70 | #97 | placed |
| `$0310` | `USR` jump, `$0310` to `$0312` | `$B248` (`FCERR`) in `$0311` and `$0312`, after the `$4C` at `$0310` | B p196 | #97 | placed |
| `$0314` | `CINV` (IRQ) | `$EA31` | L pp73 to 76; B p196 | #93 | placed |
| `$0316` | `CBINV` (BRK) | `$FE66` | L pp73 to 76; B p196 | #93 | placed |
| `$0318` | `NMINV` (NMI) | `$FE47` | L pp73 to 76; B p196 | #93 | placed |
| `$031A` | `IOPEN` | `$F34A` | L pp73 to 76; B p196 | #93 | placed |
| `$031C` | `ICLOSE` | `$F291` | L pp73 to 76; B p196 | #93 | placed |
| `$031E` | `ICHKIN` | `$F20E` | L pp73 to 76; B p196 | #93 | placed |
| `$0320` | `ICKOUT` | `$F250` | L pp73 to 76; B p196 | #93 | placed |
| `$0322` | `ICLRCH` | `$F333` | L pp73 to 76; B p196 | #93 | placed |
| `$0324` | `IBASIN` | `$F157` | L pp73 to 76; B p196 | #93 | placed |
| `$0326` | `IBSOUT` | `$F1CA` | L pp73 to 76; B p196 | #93 | placed |
| `$0328` | `ISTOP` | `$F6ED` | L pp73 to 76; B p196 | #93 | placed |
| `$032A` | `IGETIN` | `$F13E` | L pp73 to 76; B p196 | #93 | placed |
| `$032C` | `ICLALL` | `$F32F` | L pp73 to 76; B p196 | #93 | placed |
| `$032E` | `USRCMD` | `$FE66` | L pp73 to 76; B p196 | #93 | placed |
| `$0330` | `ILOAD` | `$F4A5`; Leemon prints `$F49E`, which ADR-1014 item 1 rejects | B p196; M83 p2 | #93 | placed |
| `$0332` | `ISAVE` | `$F5ED`; Leemon prints `$F5DD`, which ADR-1014 item 1 rejects | B p196; M83 p2 | #93 | placed |

## Held by kernal.md

[kernal.md](kernal.md#layout) holds the addresses that its anchors fix, and each stays whichever group an address
belongs to: `$E37B`, `$E394`, `$E544`, `$EA31`, `$EA81`, `$EA87`, `$F6BC`, `$F6ED`, `$FCE2`, `$FE43`, `$FE47`,
`$FE66`, `$FEBC`, `$FF48`, `$FF5B` and `$FF80`. Its other anchors have their rows above, but for `$EF0E`, which serves
the serial bus's timing, and `$E386`, `$ECB7` and `$F5BD`, which place the code beside them; no program relies on these.
[The jump table](kernal.md#the-jump-table) keeps its entries from `$FF81` to `$FFF5`, and the hardware vectors at
`$FFFA`, `$FFFC` and `$FFFE` hold `$FE43`, `$FCE2` and `$FF48`.
[basic.md](basic.md#layout) holds BASIC's cold and warm start vectors at `$A000` to `$A003`.

## Addresses No Group Holds

These addresses appear in the sources or the records and no story places them. Each has its reason.

| Address | Name | Why nothing places it | Source | Story | State |
| --- | --- | --- | --- | --- | --- |
| `$A43A` | after `jmp ($0300)` | The instruction after the jump in Leemon's example, not the vector's default, which is `$E38B` | L p68; ADR-1014 | none | no place |
| `$AABC` | `FOUTDIRECT` | XC=BASIC 2 defines the symbol and no call is found; neither map lists it | X2 lib/nucleus.asm:33 | none | no place |
| `$AEFF` | check and skip comma | The maps print it; G and T call `$AEFD`, which is among the 87 | L ch5; B p232 | none | no place |
| `$BBC7` | FAC1 to memory | The maps print it; programs call `$BBD4`, which is among the 87 | L ch5; B p234 | none | no place |
| `$E043` | `POLYX` | The maps alone list it; its label stands there, and no program is shown using it | L ch7; B pp234 to 235; ADR-1013 item 2 | none | no place |
| `$E059` | `POLY` | The maps alone list it; its label stands there, and no program is shown using it | L ch7; B pp234 to 235; ADR-1013 item 2 | none | no place |
| `$E12A` | `SYS` | The maps alone list it, in the stretch `$E0F9` to `$E263`, and no program is shown using it | L ch7; B p235; ADR-1015 | none | no place |
| `$E156` | `SAVE` | As `$E12A` | L ch7; B p235 | none | no place |
| `$E165` | `VERIFY` | As `$E12A` | L ch7; B p235 | none | no place |
| `$E168` | `LOAD` | As `$E12A` | L ch7; B p235 | none | no place |
| `$E1BE` | `OPEN` | As `$E12A`; programs enter `OPEN` at `$E1C1`, among the 21 further addresses | L ch7; B p235 | none | no place |
| `$E1C7` | `CLOSE` | As `$E12A`; programs enter `CLOSE` at `$E1CC`, among the 21 further addresses | L ch7; B p235 | none | no place |
| `$E219` | `OPEN` and `CLOSE` parameters | As `$E12A` | L ch7; B p235 | none | no place |
| `$E268` | `SIN` | A misprint in Leemon's 1984 header; his function table, L87 and B give `$E26B` | L ch7 | none | no place |
| `$E2EF` | `SINCON` | Leemon's map alone lists it; ADR-1012 counts the 31 bytes from it to `$E30E`, where `ATN` stands | L ch7; ADR-1012 | none | no place |
| `$E8D1` | colour table | A misprint in Leemon's 1984 text; L87 and B give `$E8DA` | L ch7 | none | no place |
| `$F49E` | Leemon's `LOAD` default | The entry that leads to the vector; a default there would jump to itself, so ADR-1014 item 1 takes `$F4A5` | L p76; L87; ADR-1014 | none | no place |
| `$F5DD` | Leemon's `SAVE` default | As `$F49E`; ADR-1014 item 1 takes `$F5ED` | L p76; L87; ADR-1014 | none | no place |

### Groups without rows

- **The jump table's other 28 targets.** No program is shown calling the routines behind them, and both maps tell
  programs to use the jump table, whose entries keep their addresses. They lie from `$E4AD` up in the KERNAL, where each
  would pin a routine in place.
- **261 locations ADR-1010 counts as a map's alone.** The count holds 15 of the 21 further addresses, which programs
  use and which have their rows above, as do a few others for another reason. `$A7E7`, `$AE8D`, `$B3A2`, `$B7A1`,
  `$BC44` and `$AABC` are counted among the 261 though neither map lists them. ADR-1010 gives the rest no place of
  their own; `$F6BC` and `$FEBC` among them stay, as anchors that kernal.md holds. Leemon says that direct jumps into
  the ROM may fail with later KERNALs, which is why Commodore provides the jump table, and Butterfield's appendix
  says to stay with it.
- **44 tables and texts ADR-1010 counts as a map's alone.** The count holds `$A09E`, `$E2EA` and `$EBC2`, three of
  the 21 further addresses, which have their rows above. ADR-1010 gives the rest no place of their own; `$FF80` among
  them stays, as an anchor that kernal.md holds.
- **Two addresses for one routine.** `$B79B` and `$B79E` are both among the 87: the first is where the `jsr CHRGET`
  before `GETBYT` stands and the second is `GETBYT` (ADR-1011). For `$AEFD` and `$AEFF`, and `$BBD4` and `$BBC7`, the
  programs use the first of each, which is among the 87, and the maps' address has a row above.

## XC=BASIC's Runtime

Q3 of [the design](../own-roms.md#open-questions) is decided: XC=BASIC 2 calls 21 ROM addresses outside the jump
table, and XC=BASIC 3 uses `$E566`, `$EA7E`, `$EA81` and `jmp ($A002)`. Both are under the MIT License:

- XC=BASIC 2, <https://github.com/neilsf/XC-BASIC> at commit `c66766fca90dc36ba684c88858c698e259bea719`, copyright
  2019 Csaba Fekete.
- XC=BASIC 3, <https://github.com/neilsf/xc-basic3> at commit `a64e4c12161b7548bcda9ce1e6ae7b8ffcf076fc`, copyright
  2021 Csaba Fekete.

Each of the 21 addresses of XC=BASIC 2 has a row among the 87, with the tag X2 in its Source. Its symbol, where it is
defined and where it is called, with `n` for `lib/nucleus.asm`, `st` for `lib/stdlib.asm` and `sr` for
`lib/strings.asm`:

| Address | Symbol | Defined at | Called at |
| --- | --- | --- | --- |
| `$B1BF` | `FACINX` | n:35 | n:1064, n:1076 |
| `$B391` | `GIVAYF` | n:34 | n:1031, n:1043 |
| `$B7B5` | `STRVAL` | n:49 | sr:515 |
| `$B853` | `FSUBT` | n:39 | n:1097 |
| `$B86A` | `FADDT` | n:38 | n:1087 |
| `$BA28` | `FMULT` | n:36 | n:1221 |
| `$BA8C` | `CONUPK` | n:29 | n:424 |
| `$BB0F` | `FDIV` | n:37 | n:1233 |
| `$BBA2` | `MOVFM` | n:28 | n:409 |
| `$BBD4` | `MOVMF` | n:30 | n:437 |
| `$BC39` | `SGN` | n:48 | n:1922 |
| `$BC58` | `FABS` | n:41 | n:1868 |
| `$BC5B` | `FCOMP` | n:31 | n:830 |
| `$BDDD` | `FOUT` | n:32 | n:1943, st:166 |
| `$BF71` | `SQR` | n:47 | n:1913 |
| `$E097` | `FRAND` | n:40 | n:1842 |
| `$E264` | `FCOS` | n:43 | n:1886 |
| `$E26B` | `FSIN` | n:42 | n:1877 |
| `$E2B4` | `FTAN` | n:45 | n:1895 |
| `$E30E` | `FATN` | n:44 | n:1904 |
| `$E716` | `KERNAL_PRINTCHR` | st:3 | st:24, st:53, st:62 and five more sites |

XC=BASIC 2 also defines `$AABC`, `$BC3C` and `$BC9B` and no call to them is found. XC=BASIC 3, for the C64, uses four
addresses:

- `jmp ($A002)`, the warm start vector, at `lib/sys/sys.asm:173`.
- `$E566`, `KERNAL_HOME`, defined at `lib/io/_screen.asm:3` and jumped to at line 683 for the C64; the call at line 658
  is in the branch for the other targets.
- `$EA81`, `irqexit`, defined at `lib/irq/_c64.asm:37` and jumped to at lines 159, 172, 185 and 197.
- `$EA7E`, jumped to at `lib/irq/_c64.asm:205`.
