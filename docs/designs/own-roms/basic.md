# C64 ROMs: BASIC

An annex of [the ROMs' design](../own-roms.md). It specifies the BASIC ROM in `roms/basic/`: where its source comes
from, and each change that makes it Commodore 64 BASIC V2.

## Source

Commodore 64 BASIC V2 is Microsoft's BASIC for the 6502 with Commodore's changes. Microsoft published that source,
version 1.1 of 1978, under the MIT License; it holds the configuration Microsoft built for Commodore's PET
(`REALIO=3`).

- `vendor/ms-basic/m6502.asm` is that file, byte for byte, with its `LICENSE`.
- `tools/basic-port.mjs` ports it to 64tass, mechanically: `node tools/basic-port.mjs vendor/ms-basic/m6502.asm
  <out>` keeps 188 conditional blocks, drops 109, and assembles to 8455 bytes: the figures
  `tools/basic-port.test.mjs` holds the port to. `roms/basic/macros.asm` holds the source's macros.
- `roms/basic/basic.asm`, `roms/basic/tail.asm` and `roms/basic/trig.asm` are that output, changed. Every change is
  the project's own, made from this document, and carries or sits under a comment that begins `; C64:` and names what
  it does. A line the port translates wrongly is fixed in `tools/basic-port.mjs`, with its case in
  `tools/basic-port.test.mjs`, never by hand in these files, so the tool's output needs no correction: that test fails
  on a line that begins `; PORT:` in any of them.

Labels are Microsoft's, cut to six characters as its assembler did, in upper case. Never copy a line from a
Commodore ROM listing or disassembly into these files ([provenance](../own-roms.md#provenance)).

## Layout

| From | To | File | Holds |
| --- | --- | --- | --- |
| page zero, page one | | `basic/basic.asm` | The variables, as `.virtual` blocks |
| `$A000` | `$A003` | `basic/basic.asm` | `.word $E394, $E37B`: the cold and warm start, which emulators also know the ROM by |
| `$A004` | `$A00B` | `basic/basic.asm` | `.text "NCODEBAS"`, the ROM's name ([ADR-1003](../../decisions/1003-the-roms-print-ncode-groups-name.md)) |
| `$A00C` | `$A434` | `basic/basic.asm` | From `STMDSP`, the statement table, to `REASON`, then `$AA` up to the anchor |
| `$A435` | `$A7E0` | `basic/basic.asm` | From `OMERR`, an anchor, through `ERROR`, the main loop and `LIST` to `NEWSTT` |
| `$A7E1` | `$B84F` | `basic/basic.asm` | From `GONE`, an anchor, to `FADDH`, which ends at the next anchor |
| `$B850` | `$BDDC` | `basic/basic.asm` | From `FSUB`, an anchor, to `LINPRT` |
| `$BDDD` | `$BF51` | `basic/basic.asm` | From `FOUT`, an anchor, to the end of its powers of ten, at `TIMEND` |
| `$BF52` | `$BF61` | `basic/basic.asm` | `ERRCLR`, which `ERROR` calls, and `LINOUT`, which `LINPRT` calls |
| `$BF62` | `$BF70` | | Free, filled with `$AA` |
| `$BF71` | `$BFFC` | `basic/basic.asm` | From `SQR`, an anchor, to the first 16 bytes of `EXP` |
| `$BFFD` | `$BFFF` | `basic/basic.asm` | `jmp STOLD` |
| `$E000` | `$E0F8` | `basic/tail.asm` | From `STOLD`, the rest of `EXP`, to the end of `RND` at `$E0EF`, then free |
| `$E264` | `$E37A` | `basic/trig.asm` | From `COS`, an anchor, to the end of `ATN`'s constants |

The build fails when the code before an anchor passes it, when `EXP`'s part in the BASIC ROM doesn't end at `$BFFC`, and
when `trig.asm` passes `$E37B`. Microsoft's `INIT`, the last routine of its source, is in none of these files:
[start-up](#start-up) replaces it.

BASIC runs over the seam between the two ROMs inside `EXP`, as published: BASIC's ends with a jump to `$E000`, where
the KERNAL's begins with `STOLD`
([ADR-1013](../../decisions/1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md) puts it there).
From `SQR` to `ATN` the functions keep Microsoft's order and lengths, so `SQR`'s anchor, the ROM's start and `COS`'s
anchor place them all.

The arithmetic, its constants and the number's input and output stand at the addresses programs call, which
[addresses.md](addresses.md#the-87-addresses-programs-use) lists. BASIC keeps Microsoft's order, and from `FSUB` to
`LINPRT` and from `FOUT` to `TIMEND` also the published lengths, so two anchors place them all: `#anchor $b850, $aa`
fails the build when the code before it runs past the address, and fills the gap up to it with `$AA`. `LINPRT` has 16
bytes up to `FOUT`, 4 fewer than its code takes, so its call of `FOUT` and the text's address are in `LINOUT`, behind
`ERRCLR` ([ADR-1011](../../decisions/1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md)
shortens the stretches that are too long).

The error routine, the main loop, the tokeniser, `LIST` and the statement loop, from `ERROR` at `$A437` to `IGONE` at
`$A7E4`, stand at theirs by four anchors, whose gaps come to seven bytes. The byte before `OMERR` is `$AA`. Code runs
into the other three gaps, so they hold `nop`: four bytes before `TYPERR` at `$A462`, one before `MAIN` at `$A480` and
one before `GONE` at `$A7E1`. Two stretches there are shortened: `ERROR` to `READY` by `ERRCLR`, behind `TIMEND`, which
[Errors](#errors) describes, and `IMAIN` to `ICRNCH` by `INLIN`'s call of `CQINCH`, which goes there itself and not
through Microsoft's `INCHR`, a routine of that one call.

`PRINT`, `GET`, the evaluation of expressions, the search for a variable and the routines that read a program's
parameters and convert numbers, from `PRINT` at `$AAA0` to `PEEK` at `$B80D`, stand at theirs by six anchors, each in
front of a routine or a constant that no code runs into, so their gaps hold `$AA`: 7 bytes before `STRDON`, 6 before
`STROUT`, 2 before `NEXT`, 3 before `PIVAL`, 10 before `PTRGET` and 2 before `POS`. Three stretches are shortened, by
four bytes in all: `PTRGET` to `N32768` by two, where `DEC` makes `VALTYP` 255; `AYINT` to `GIVAYF` by one, where
`NOTFDD` clears `CURTOL + 1` with Y; and `GETBYT` to `GETNUM` by one, where `VAL` takes its terminating 0 from Y.
`PTRGET` makes no variable for BASIC's own search for a value, which it tells by its caller's address: `NOTFNS` tests
both bytes of it, as Microsoft's source does outside its Commodore configuration, so a program can call `$B08B` from
any address, and a loop that stores a new variable's five zeros makes room for the test.

Three labels name places where a program enters a routine behind its start: `GETSTA` in `GET`, `EVALCH` in `EVAL` and
`STRVAL` in `VAL`. `FACINT`, at `$B1AA` between `N32768` and `INTIDX`, is this project's own: it calls `AYINT` and
returns the integer's high byte in A and its low byte in Y, as the default of `ADRAY1` does
([ADR-1014](../../decisions/1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md)).

Bytes `$BF52/$BF53` of the BASIC ROM and `$E4B9/$E4BA` of the KERNAL ROM must not both be `$4F $52`: vc64web reads
that as another maker's ROM. `tools/roms-build.mjs` fails on it.

## Memory

The variables sit where the C64's published memory map has them. The port's page zero begins at 0 with the PET's
layout; these changes make it the C64's:

| Change | Result |
| --- | --- |
| The block begins at `$03`, with `ADRAY1 .word ?` and `ADRAY2 .word ?` in place of `USRPOK jmp FCERR` | `CHARAC` is `$07`, `ENDCHR` `$08` |
| `TRMPOS .fill 1` and `VERCK .fill 1` follow `ENDCHR` | `COUNT` is `$0B`, `VALTYP` `$0D`, `TANSGN` `$12` |
| The block has no `CNTWFL`, `LINWID` or `NCMWID` | `CHANNL` is `$13`, `LINNUM` `$14`, `TXTTAB` `$2B`, `VARTAB` `$2D`, `MEMSIZ` `$37`, `FACEXP` `$61`, `CHRGET` `$73`, `TXTPTR` `$7A`, `RNDX` `$8B` |

Microsoft's `TRMPOS`, the cursor's column, is the KERNAL's `$D3`: every use of it in the code becomes `PNTR`,
defined as `$D3`, and the name `TRMPOS` goes to `$09`, which the map lists and the code doesn't use.

Constants: `ROMLOC` `$A000`, `RAMLOC` `$0800`, `BUF` `$0200`, `BUFLEN` 89, `LINLEN` 40, `CLMWID` 10, `STKEND` `$01FB`,
`CQTIMR` `$A0`, `CQSTAT` `$90`, `CQHTIM` `$DC04`. `USRPOK` is `$0310`: the `JMP` of the `USR` function, with its
address at `$0311`.

Six vectors at `$0300`, which [start-up](#start-up) fills, let programs take over parts of BASIC. Each is taken with
a `jmp ($03xx)` placed where the routine begins, the label moving to the instruction after it. A vector's default is
that label, but for `$0300`: its default is `basic_error`, at `$E38B`, which leads to `IERROR`.

| Vector | Routine | Label after the jump |
| --- | --- | --- |
| `$0300` | `ERROR`: print an error, X its number, or with bit 7 of X set go to `READY` | `IERROR` |
| `$0302` | `MAIN`: read a line in direct mode | `IMAIN` |
| `$0304` | `CRUNCH`: turn a line's words into tokens | `ICRNCH` |
| `$0306` | `QPLOP`: `LIST` prints a token | `IQPLOP` |
| `$0308` | `GONE`: run the next statement | `IGONE` |
| `$030A` | `EVAL`: read one operand of an expression | `IEVAL` |

`SYS` passes the registers through `$030C` (A), `$030D` (X), `$030E` (Y) and `$030F` (the status).

## Errors

`ERROR` takes a number in X, not Microsoft's two-letter code. Its table is 30 addresses of messages, each message
ending with its last character plus `$80`:

| X | Message | X | Message | X | Message |
| --- | --- | --- | --- | --- | --- |
| 1 | `TOO MANY FILES` | 11 | `SYNTAX` | 21 | `ILLEGAL DIRECT` |
| 2 | `FILE OPEN` | 12 | `RETURN WITHOUT GOSUB` | 22 | `TYPE MISMATCH` |
| 3 | `FILE NOT OPEN` | 13 | `OUT OF DATA` | 23 | `STRING TOO LONG` |
| 4 | `FILE NOT FOUND` | 14 | `ILLEGAL QUANTITY` | 24 | `FILE DATA` |
| 5 | `DEVICE NOT PRESENT` | 15 | `OVERFLOW` | 25 | `FORMULA TOO COMPLEX` |
| 6 | `NOT INPUT FILE` | 16 | `OUT OF MEMORY` | 26 | `CAN'T CONTINUE` |
| 7 | `NOT OUTPUT FILE` | 17 | `UNDEF'D STATEMENT` | 27 | `UNDEF'D FUNCTION` |
| 8 | `MISSING FILE NAME` | 18 | `BAD SUBSCRIPT` | 28 | `VERIFY` |
| 9 | `ILLEGAL DEVICE NUMBER` | 19 | `REDIM'D ARRAY` | 29 | `LOAD` |
| 10 | `NEXT WITHOUT FOR` | 20 | `DIVISION BY ZERO` | 30 | `BREAK` |

Microsoft's symbols take these numbers: `ERRNF` 10, `ERRSN` 11, `ERRRG` 12, `ERROD` 13, `ERRFC` 14, `ERROV` 15,
`ERROM` 16, `ERRUS` 17, `ERRBS` 18, `ERRDD` 19, `ERRDV0` 20, `ERRID` 21, `ERRTM` 22, `ERRLS` 23, `ERRBD` 24,
`ERRST` 25, `ERRCN` 26, `ERRUF` 27.

`ERROR` jumps through `$0300` to `basic_error`, in `roms/kernal/basic_init.asm`: when X has bit 7 set, it goes to
`READY` with no message, and otherwise to `IERROR`. `IERROR` puts the address of the message in `INDEX1`, `$22` and
`$23`. From `ERRTXT`, `ERRCLR` calls `CLRCHN` (`$FFCC`) and sets `CHANNL` to 0, and a new line, `?`, the message and
`  ERROR` with two spaces follow; then, as Microsoft's code does, ` IN ` and the line number when a program was running,
and `READY.`. Numbers 1 to 9 are also the KERNAL's own [error numbers](kernal.md#channels).

A program, a typed line and a listing end through `$0300` too, and so does the warm start: `basic_ready`, at `$E386`,
loads X with `$80` and jumps through the vector, whose default goes to `READY`. So a program that hooks the vector sees
each end, as published ones expect:

- The `EXEC` command in *Your Commodore* [issue 17](https://archive.org/details/17-your-commodore-magazine), page 65,
  reads its next command when its hook is called with the carry clear, as it is when a program or a typed line ends.
- The protection against `LIST` on page 13 puts `$FCE2` in the vector, so a listing's end resets the machine.
- [*Mapping the Commodore 64*](https://archive.org/details/Compute_s_Mapping_the_Commodore_64) (1984), page 211, says
  that the warm start jumps through the vector.

`BREAK` goes on to `READY` itself, and the cold start does too, since it has just set the vector. A typed `LOAD` that
succeeds doesn't pass the vector either: it prints `READY.` itself and reads the next line.

A program prints an error of its own in one of two ways, which
[ADR-1024](../../decisions/1024-an-errors-message-is-looked-up-before-a447-and-e38b-tests-for-no-error.md) fits into the
routine:

- It sets `$22` and `$23` to a message whose last character has bit 7 set and jumps to `ERRTXT`, at `$A447`.
- It prints its message itself and jumps to `TYPERR`, at `$A462`, which prints `  ERROR` and what follows it.

Every call of the KERNAL's `CHKIN`, `CHKOUT`, `CHRIN`, `CHROUT`, `GETIN`, `OPEN` and `CLOSE` from BASIC checks the
carry on return: set, with A not 0, is `ERROR` with X = A; set with A 0 is the same path as the STOP key. 240 is no
error: `OPEN` and `CLOSE` return it for [RS-232's buffers](#io-statements).

## Statements and Functions That Differ

- **`PRINT`, `POS`, `TAB(`, `SPC(` and the comma** use `PNTR`. A comma moves to the next column that is a multiple
  of 10.
- **A new line** (`CRDO`) sends 13, and then 10 only when `CHANNL` is 128 or more.
- **The messages** `READY.`, `BREAK`, `?EXTRA IGNORED` and `?REDO FROM START` keep the 13 and 10 Microsoft's source
  gives them: the [screen](kernal.md#the-screen) does nothing with 10.
- **`READY`** prints 13, 10, `READY.`, 13, 10, so `READY.` is on the row after the one the cursor is on. After a
  `PRINT` that ended its line the cursor is on an empty row, which stays blank above `READY.`; after an error
  message, `BREAK` or a listing, the cursor is still on their last row, and `READY.` is on the next one.
- **Line numbers** (`LINPRT`: `LIST`, ` IN ` and the banner) print with no space before them.
- **A typed line** ends with the new line `FININL` prints, as in Microsoft's code, and only while `CHANNL` is 0. While
  the output goes to the screen, the KERNAL's [line input](kernal.md#line-input) prints none, so with another number in
  `CHANNL` the next text follows on the row that was typed on, [one space](kernal.md#line-input) behind it: behind the
  answer to an `INPUT#` from the keyboard
  ([COMPUTE!, issue 32, "Perfect Commodore INPUTs"](https://www.atarimagazines.com/compute/issue32/102_1_PERFECT_COMMODORE_INPUTS.php))
  or to an `INPUT` after `POKE 19,1`, and behind a line typed while `CMD` sends the output to a file on the screen. So
  after `OPEN 4,3:CMD 4`, the line `PRINT#4:CLOSE 4:PRINT ST` shows ` 0` on the row below it. While `CMD` sends the
  output to another device, such as a printer, the line input itself moves the cursor to the next row.
- **`INLIN`** stops with `ERRLS` when a line passes `BUFLEN` characters.
- **`INPUT`** answered with RETURN alone leaves its variables as they are, and the program goes on. Microsoft's code ends
  the program there, as the PET does; the
  [*Commodore 64 Programmer's Reference Guide*](https://archive.org/details/c64-programmer-ref), page 54, and
  [C64-Wiki's page on `INPUT`](https://www.c64-wiki.com/wiki/INPUT) give what a C64 does. `BUFFUL` jumps to `DATA`, which
  skips to the end of the statement, in place of `STPEND`. A row of `??`, for the items that are missing, takes RETURN
  alone as an empty item. Where no `? ` stands on the cursor's row, as when it ends the row before, the KERNAL's
  [line input](kernal.md#line-input) returns one space for the empty row. `FININL` takes it away while `CHANNL` is 0,
  through `INPBLK`, so the variables stay as they are there too. After `POKE 19,1` the space stays, and an empty row
  gives `INPUT` a null string or 0, as it gives `INPUT#`: the ROM's own choice.
- **`INPUT#`** from the keyboard, answered with RETURN alone, gives a null string or 0 when the cursor began at the
  start of an empty row, and waits for another line when it began behind a prompt:
  [COMPUTE!, issue 32, "Perfect Commodore INPUTs"](https://www.atarimagazines.com/compute/issue32/102_1_PERFECT_COMMODORE_INPUTS.php)
  tries both. *Mapping the Commodore 64 & 64C*, location 19, says only that RETURN alone is ignored, which is the second
  case. The code is Microsoft's: `GETAGN` reads another line while the buffer is empty. On an empty row it isn't: the
  KERNAL's [line input](kernal.md#line-input) returns one space, which `CHRGET` skips. No source names the space: it is
  what makes Microsoft's code give both results. From a file on the screen, device 3, an empty row is an empty item in
  the same way: the [*Commodore 64 Programmer's Reference Guide*](https://archive.org/details/c64-programmer-ref), page
  55, has `INPUT#` read an entire logical line there and move to the next.
- **`PEEK`** reads any address: it has no check like the one that keeps the PET's BASIC from reading its ROM.
- **`WAIT 6502,n`** is an ordinary `WAIT`. Microsoft's source hides a message there, for the PET alone: neither its
  routine nor its ten bytes is in the ROMs, which leaves `FADD` and `ATN` their published distances
  ([ADR-1012](../../decisions/1012-the-roms-drop-microsofts-hidden-message.md) drops the message).
- **`RND(0)`** takes its seed from `CQHTIM`: the CIA's timer and clock.
- **`RND`'s constants**, `RMULZC` and `RADDZC`, are five bytes each, as every number in memory is: Microsoft's source
  gives them four, so each has a 0 behind it. The numbers of `RND(1)` then follow the published sequence:
  `RND(-8008/10371)` sets a seed from which each `RND(1)` is `.166823086`
  ([C64-Wiki's page on `RND`](https://www.c64-wiki.com/wiki/RND)).
- **`N32768`**, the -32768 that `AYINT` compares with, has a fifth byte, a 0, for the same reason: `-32768` is then an
  integer, so `A%=-32768`, `NOT -32768` and `-32768 AND 255` work.
- **`TI` and `TI$`** read the KERNAL's clock, through `CQTIMR`. **`ST`** is what `READST` (`$FFB7`) returns: the
  status in `$90`, or RS-232's while that channel was the last I/O used ([kernal.md](kernal.md#rs-232)).
- **`CLR`, `NEW` and `RUN`** close every file with `CLALL` (`$FFE7`), as Microsoft's code does through `CQCALL`.
- **The STOP key:** `ISCNTC` is a routine of its own, placed right before `STOP`: `jsr $FFE1`, then on into `STOP`
  with the KERNAL's flags, zero and carry both set while the key is down. The PET's KERNAL jumped into BASIC
  itself; the C64's only reports.
- **Control-O** mutes no output: `PRINT` has no `CNTWFL`, the switch that mutes it in Microsoft's source.

Tokens are `$80` (`END`) to `$CB` (`GO`), and `$FF` for π, as the source's Commodore configuration has them:
`tools/basic-tokenize.mjs`, which tokenizes the listings in `tools/fixtures/`, is the check.

## I/O Statements

The statement table's entries for `LOAD`, `SAVE`, `VERIFY`, `SYS`, `OPEN` and `CLOSE` point at them, each as its address
minus 1. `SYS`, `OPEN` and `CLOSE` are in `roms/kernal/basic_calls.asm`, at `$E0F9` to `$E1D3`; `SAVE` is in
`roms/kernal/basic_params.asm`, at `$E1D4` to `$E263`; and `LOAD` and `VERIFY`, which don't fit there, are in
`roms/kernal/basic_io.asm`
([ADR-1015](../../decisions/1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) says
which go where). Machine code enters them at four addresses, and at the first three BASIC's memory follows RS-232's
buffers as it does behind the statements, below:

- **`$E0F9`**, `basic_io_error`: a jump there with a KERNAL error number in A prints BASIC's message for it. 240 is no
  error and prints nothing: BASIC goes on as behind `OPEN`.
- **`$E1C1`**, `open_go`: opens the file that `SETNAM` and `SETLFS`, or `$B7` to `$BC`, describe, and prints the error
  when that fails.
- **`$E1CC`**, `close_go`: closes the file whose number is in A, with the same check.
- **`$E1D4`**, `basic_params`, which reads the parameters of `LOAD`, `SAVE` and `VERIFY`: a program calls it to read a
  name, a device and a secondary address after its `SYS`, and goes on at the comma behind them.

The statements:

- **`SYS address`**: evaluate with `FRMNUM` and `GETADR`. Load A, X, Y and the status from `$030C`-`$030F`, call
  the address, and store all four back.
- **`LOAD`, `SAVE`, `VERIFY`** take `["name" [, device [, secondary]]]`. Defaults: an empty name, device 1,
  secondary 0, which go to the KERNAL first, through `SETNAM` and through `SETLFS` with logical number 0. Read the
  name with `FRMEVL` and `FRESTR`, each number with `GETBYT` after `CHKCOM`, and hand each one over as it is read,
  through `SETNAM` or `SETLFS` again: BASIC writes none of the KERNAL's locations itself. The name comes first: a
  comma with no name before it is a syntax error.
  - `SAVE`: `$FFD8` with A = `TXTTAB`'s address, X and Y = `VARTAB`.
  - `LOAD` and `VERIFY`: `VERCK` = 0 or 1; `$FFD5` with A = `VERCK`, X and Y = `TXTTAB`.
  - A set carry is an error, as [above](#errors).
  - After `VERIFY`: status bit 4, a difference, or bit 1, a read time-out, is error 28; otherwise print a new line,
    `OK` and a new line, so what a program prints next begins on a row of its own.
  - After `LOAD`: any status bit but 6 is error 29. In direct mode, set `VARTAB` to X and Y, print the `REDDY`
    message and jump to `FINI`, which clears the variables, links the lines and goes on at `MAIN`. In a program,
    keep `VARTAB`, call `STXTPT`, `LNKPRG`, the `RESTORE` statement's routine and `STKINI`, and go on at `NEWSTT`:
    the loaded program runs from its start with the variables kept.
- **`OPEN file [, device [, secondary [, "name"]]]`**: defaults device 1, secondary 0, an empty name, handed
  over through `SETNAM` and `SETLFS` in the same way; then on into `open_go`, which calls `$FFC0`. **`CLOSE`** takes
  the same parameters and uses the file number alone, as
  [C64-Wiki's page on `CLOSE`](https://www.c64-wiki.com/wiki/CLOSE) says, so `CLOSE 1,8,15` closes file 1; then on
  into `close_go`, which calls `$FFC3`. `open_params` reads the parameters for both.
- **BASIC's memory after `OPEN` and `CLOSE`.** Besides its cold start, BASIC reads `MEMTOP` (`$FF99`) at these two
  statements, to follow
  [ADR-1006](../../decisions/1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md),
  which has RS-232's `OPEN` take two pages of buffers from the top of memory and its `CLOSE` give them back
  ([kernal.md](kernal.md#rs-232)). Both return 240 with the carry set when they do, which BASIC takes as success, as it
  takes a clear carry
  ([ADR-1038](../../decisions/1038-open-and-close-return-240-when-rs-232s-buffers-move-the-top-of-memory.md), by which
  `OPEN` and `CLOSE` return 240 when the buffers move the top of memory). After an `OPEN` on device 2, `open_memory` in
  `roms/kernal/basic_io.asm` takes a `MEMTOP` below `MEMSIZ` into `MEMSIZ`, and in either case sets `FRETOP` to `MEMSIZ`
  and goes on at `CLEARV`, which is `CLEARC` behind its call of `CLALL`: it clears what `CLR` clears and closes no file.
  So `OPEN 2,2,0,CHR$(6)` belongs at the start of a program, before its first variable. `CLOSE` runs `close_memory`
  there: when `MEMSIZ` holds `MEMTOP` before the KERNAL's `CLOSE` and `MEMTOP` is higher after it, `MEMSIZ` takes the
  new `MEMTOP`, so a `MEMSIZ` that a program lowered further with `POKE 55` and `56` stays.
- **The three addresses and a `SYS`.** Clearing the variables empties the stack but for the return address on top. A
  statement that a program adds to BASIC can therefore open device 2 at `$E1C1`, or call `$FFC0` and send the 240 to
  `$E0F9`. A program that a `SYS` started and that does either doesn't get back to its `SYS`: it calls `$FFC0`, tests
  A for 240 and looks after BASIC's pointers itself.

Direct mode is `CURLIN + 1` equal to `$FF`. `READY` sets the KERNAL's message flag `$9D` to `$80`; `LOAD`, `SAVE`
and `VERIFY` set it to 0 first when a program runs them, so only a typed command prints `SEARCHING` and the like.

`basic_calls.asm` also holds BASIC's calls of the KERNAL's `CHKIN`, `CHKOUT`, `CHRIN`, `CHROUT` and `GETIN`:
`basic_chkin`, `basic_chkout`, `basic_chrin`, `basic_chrout` and `basic_getin` each call the routine and return when the
carry is clear. With the carry set they go to `basic_io_error`: A not 0 is `ERROR` with X = A; A 0 sets the carry and
jumps to `STOP`, as the STOP key does. `basic_chkin` and `basic_chkout` return with X as it came, the file number, which
BASIC stores in `CHANNL` after the call: the KERNAL's `CHKIN` and `CHKOUT` change X. `basic_chkout` returns with A as it
came too, the character behind the comma of `CMD` and `PRINT#`, with which both go on into `PRINT`: so `PRINT#3,;` and
`CMD 3,TAB(5)` work.

## Start-up

In `roms/kernal/basic_init.asm`.

- **`basic_cold`**, behind `$E394`: set the stack pointer to `$FA`, the byte below `STKEND`'s low byte, where
  `STKINI` puts it too: `STKEND` itself holds the 0 that `basic_ram` stores, so no return address may lie there.
  Call `basic_vectors`, `basic_ram` and `basic_banner`; then call `SCRTCH`, from `basic_cold` itself because it
  resets the stack, and go to `READY`.
- **`basic_ready`**, at `$E386`: load X with `$80` and jump through `$0300`. [Errors](#errors) says what ends there.
- **`basic_error`**, at `$E38B`: the default of `$0300`, which [Errors](#errors) describes.
- **`basic_vectors`**: copy the six addresses `basic_error`, `IMAIN`, `ICRNCH`, `IQPLOP`, `IGONE`, `IEVAL` to `$0300`.
- **`basic_ram`**, which does what Microsoft's `INIT` did to RAM: store `$4C` at `JMPER` and at `USRPOK`, and
  `FCERR`'s address after `USRPOK`; `FACINT`'s address at `ADRAY1` and `GIVAYF`'s at `ADRAY2`. Copy `INITAT`'s bytes
  to `CHRGET` with the `MOVCHG` loop: the routine and `RND`'s seed, the five bytes 128, 79, 199, 82 and 88, of which
  Microsoft's loop leaves the last one out. Store `STRSIZ` at `FOUR6`; 0 at `BITS`,
  `CHANNL`, `LASTPT + 1` and `STKEND`, the end of the stack, where `FNDFOR` stops; 1 at `BUF - 3` and `BUF - 4`;
  `TEMPST`'s address at `TEMPPT`; `$80` at `$9D`. `MEMBOT` (`$FF9C`, carry set) gives `TXTTAB`: store 0 at that
  address, then add 1. `MEMTOP` (`$FF99`, carry set) gives `MEMSIZ` and `FRETOP`. `INITAT`'s table and `MOVCHG`'s
  loop are Microsoft's, from its `INIT`.
- **`basic_banner`**: print the banner; the number is `MEMSIZ` minus `TXTTAB`, through `LINPRT`. The banner's last
  byte is a 13: its memory line is 39 characters, so the cursor stays on that row until the 13 moves it to the
  start of the next, and `READY`'s own 13 leaves that row blank.
- **`basic_warm`**, behind `$E37B`: `CLRCHN`, `CHANNL` = 0, `STKINI`, enable interrupts, go to `basic_ready`.

The banner is a blank line, eight spaces and `**** NCODE BASIC V2 ****`, which the spaces put in the middle of the
40-column row, a blank line, and ` 64K RAM SYSTEM  38911 BASIC BYTES FREE`. After it, a blank line and `READY.`:

```text

        **** NCODE BASIC V2 ****

 64K RAM SYSTEM  38911 BASIC BYTES FREE

READY.
```

## What BASIC V2 Is Known For

The port keeps Microsoft's code where Commodore kept it, so its arithmetic, its string handling, its speed and
its long-known faults are BASIC V2's. [The design](../own-roms.md#rollout-and-phases) lists, by phase, what is
checked against the published behaviour of a C64 and what is still to be matched.

A number prints as Microsoft's `FOUT` makes it: nine digits, found by multiplying by 10 with `MUL10` until the
value is 99,999,999.9 or more, adding one half and taking the whole part. `MUL10` rounds its result to 32 bits each
time, so the ninth digit can be one away from the nearest. `ATN(1)*4` is π rounded to 32 bits, the bytes
`$82 $49 $0F $DA $A2`, and `PRINT ATN(1)*4` shows ` 3.14159266`: seven of its eight roundings go up. The constant π
(`$FF`) is one unit lower, `$82 $49 $0F $DA $A1`, and shows ` 3.14159265`. These are kept as Microsoft's code has
them. A Commodore 64 owner's posted run shows the same figures, and C64-Wiki's pages fit them:

- A Commodore 64 owner ran `10 PRINT 4*ATN(1)` and `10 PRINT π` and posted `3.14159266` and `3.14159265`
  ([Science Forums, "Methods of estimating pi", page 4,
  10 July 2012](https://www.scienceforums.net/topic/66297-methods-of-estimating-pi/page/4/#comment-689798)).
- [C64-Wiki's page on `ATN`](https://www.c64-wiki.com/wiki/ATN) gives `PRINT ATN(1)` as `0.785398163` and
  `PRINT ATN(1)*4` as `3.1415266`, a digit short, and says the result differs slightly from π: with its sixth
  digit, 9, put back it reads `3.14159266`, and no digit put back gives `3.14159265`.
- [C64-Wiki's page on π](https://www.c64-wiki.com/wiki/Pi) gives `PRINT π` as `3.14159265`, and the C64's π as
  `$82490FDAA1`, one unit below `$82490FDAA2`, the nearest to π.

`tools/basic-conformance.mjs` holds a case for each keyword, with the published description it comes from, and
`tools/roms-basic-conformance.test.mjs` runs them all. That table, `tools/roms-basic-abbreviations.test.mjs` and
`tools/roms-basic-keys.test.mjs` hold the known faults, each from
[C64-Wiki's page on BASIC](https://www.c64-wiki.com/wiki/BASIC) unless it says otherwise:

- [The multiply bug](https://www.c64-wiki.com/wiki/Multiply_bug): with `X=1+255/2^31`, `X*1-X` isn't 0 and `1*X-X` is
  another number.
- `COS(X)` and `COS(-X)` differ in their last bits ([C64-Wiki's page on `COS`](https://www.c64-wiki.com/wiki/COS)).
- `TI$` takes a time past `235959` and wraps it: `888888` reads back as `114907`
  ([C64-Wiki's page on `TI$`](https://www.c64-wiki.com/wiki/TI$)).
- `POS("")` and `IF A$+A$ THEN` leave a string on the string stack, and the third one stops the program with
  `?FORMULA TOO COMPLEX`; `IF A$ THEN` looks at the last number worked out.
- `PRINT ""+-1` ends the program with no message, and so does
  [`GOTO` with a line number](https://www.c64-wiki.com/wiki/GOTO) that begins with 35072 to 35327 and has a digit more.
- `INPUT` with a prompt longer than a row of the screen takes the prompt for a part of the answer
  ([COMPUTE!, issue 67, "Refurbish Your 64"](https://www.atarimagazines.com/compute/issue67/333_1_Refurbish_Your_64.php)).
- `LIST` shows shifted letters behind `REM` as [keywords](https://www.c64-wiki.com/wiki/REM), and stops with a syntax
  error at a shifted L ([Wikipedia, "Commodore BASIC"](https://en.wikipedia.org/wiki/Commodore_BASIC)).
- `GET` of a letter into a number ends the program with `?SYNTAX  ERROR`, which names no line because Microsoft's code
  makes it look like an error of direct mode. [C64-Wiki's German page on `GET`](https://www.c64-wiki.de/wiki/GET) gives
  the message so; its [English page](https://www.c64-wiki.com/wiki/GET) adds a line number.
