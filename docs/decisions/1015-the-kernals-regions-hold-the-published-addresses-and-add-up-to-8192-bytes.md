# 1015. The KERNAL's regions hold the published addresses and add up to 8192 bytes

- **Status:** Accepted (amended by 1016, 1022, 1025, 1033 and 1036)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) leaves six
  addresses to a story that follows this record: `$E0F9`, `$E1C1`, `$E1CC`, `$EAE0`, `$EBC2` and `$F5C1`, whose
  region map says where the keyboard, BASIC's I/O statements and the filename printer go.
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) leaves it
  which routine goes to the pool and where each region ends, and
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) leases about 1,800 of the
  KERNAL's free bytes to the tape and RS-232 in whole routines, which "whichever lands second" checks against what
  the first left.
- The KERNAL's ROM has 8,192 bytes, from `$E000`. The build of 2026-12-22 at `04a2b25` uses 5,611 and leaves 2,581 in
  13 gaps. ADR-1004's count is 2,582, one byte more, in fragment A. `kernal.md`'s Layout
  holds the files in order: `head.asm`, `tail.asm`, `basic_init.asm`, `screen.asm`, `irq.asm`, `keyboard.asm`,
  `editor.asm`, `channel.asm`, `serial.asm`, `loadsave.asm`, `time.asm`, `basic_io.asm`, `pool.asm`, `init.asm`,
  `nmi.asm` and `table.asm`, with their anchors.
- [ADR-1013](1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md) moves 140 bytes of
  `tail.asm` into BASIC's ROM and deletes `head.asm`, six bytes, and #94 frees 10 bytes that `ATN` needs
  ([ADR-1012](1012-the-roms-drop-microsofts-hidden-message.md)). The KERNAL then uses 5,455 bytes: 5,611 less 156.
  The part of `tail.asm` that stays is 527 bytes: the 238 from `STOLD` to the byte before `COS`, and `COS` to
  `ATNCON`, 289 before #94 and 279 with its 10 bytes freed.
- Butterfield's Appendix C (pp. 234 and 235) has BASIC's I/O statements in `$E0F9` to `$E263`, 363 bytes: the
  error-checked KERNAL calls at `$E0F9`, `SYS` `$E12A`, `SAVE` `$E156`, `VERIFY` `$E165`, `LOAD` `$E168`, `OPEN`
  `$E1BE`, `CLOSE` `$E1C7`, the `LOAD` and `SAVE` parameters `$E1D4` and the `OPEN` and `CLOSE` parameters `$E219`.
  Of those, `$E1D4` is among ADR-1010's 87 addresses, and `$E0F9`, `$E1C1` and `$E1CC` are among its 21 further ones.
  `$E1C1` and `$E1CC` lie 3 bytes inside `OPEN` and 5 inside `CLOSE`.
- `roms/kernal/basic_io.asm` is 405 bytes, 42 more than the gap: the wrappers `basic_chkin` to `basic_io_stop` 52,
  `basic_sys` with `sys_back` 44, `basic_quiet` 10, `basic_params` 73, `basic_save` with `loadsave_error` 21,
  `basic_verify` 4, `basic_load` to `load_run` 98, `basic_open` 93 (its parser is inline, where the published `OPEN`
  is 9 bytes and shares one) and `basic_close` 10. `PRINT#`, `CMD`, `GET` and `INPUT#` are BASIC's own.
- The interrupt handler calls nothing below `$E000`, and the BRK and RESTORE path ends in `jmp ($A002)`, a pointer in
  BASIC's ROM that leads to `$E37B`. Every region below is at `$E000` or above.
- The keyboard: Leemon's "64word" (pp. 59 to 61) ends with `jmp $EB48` and `jmp $EAE0` and builds a pointer to `$EBC2`
  in `$F5/$F6`; the published `$EA87` is the scan, `$EB81` the first decode table and `$EBC2` the second.
  `keyboard.asm` is 560 bytes, `jmp scan_keyboard` and the scan at `$EA87`, and four tables of 65 bytes.
  [ADR-1014](1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md) gives
  `$028F` a vector that leads to `$EB48`.
- The filename printer is `ls_print_name` in `loadsave.asm`, 19 bytes, entered by `jsr` and ending in `rts`. Butterfield
  puts "print filename" at `$F5C1` (p. 237), and a program in *Your Commodore* 17 jumps to it.
- ADR-1014 gives the vectors' defaults, and ADR-1011 lets a `jmp` stub stand at an address where the routine doesn't
  fit. The 11 defaults `$F13E`, `$F157`, `$F1CA`, `$F20E`, `$F250`, `$F291`, `$F32F`, `$F333`, `$F34A`, `$F4A5` and
  `$F5ED` lie in the span that holds the channels, the serial bus, `LOAD` and `SAVE`.

## Decision

1. **The regions are these.** Each row's bytes are its range, and the rows add up to 8,192; "Used" and "Free" add up
   to the same.

   | From | To | Bytes | Holds | Used | Free |
   | --- | --- | --- | --- | --- | --- |
   | `$E000` | `$E0F8` | 249 | `tail.asm` from `STOLD` to the byte before `COS`; `RND` at `$E097` | 238 | 11 |
   | `$E0F9` | `$E263` | 363 | BASIC's I/O statements, item 2 | 303 | 60 |
   | `$E264` | `$E37A` | 279 | `COS`, `SIN`, `TAN`, `ATN` and their constants | 279 | 0 |
   | `$E37B` | `$E4B8` | 318 | `basic_init.asm`: `jmp basic_warm`, then BASIC's start-up | 296 | 22 |
   | `$E4B9` | `$E543` | 139 | Nothing | 0 | 139 |
   | `$E544` | `$EA30` | 1,261 | `screen.asm` | 1,143 | 118 |
   | `$EA31` | `$EA86` | 86 | `irq.asm` | 73 | 13 |
   | `$EA87` | `$ECB6` | 560 | `keyboard.asm`, item 4 | 560 | 0 |
   | `$ECB7` | `$EDD9` | 291 | `editor.asm` | 291 | 0 |
   | `$EDDA` | `$EFB2` | 473 | `channel.asm` | 473 | 0 |
   | `$EFB3` | `$F1A9` | 503 | `serial.asm` | 503 | 0 |
   | `$F1AA` | `$F6BB` | 1,298 | `loadsave.asm`, then fragment A, item 3 | 485 | 813 |
   | `$F6BC` | `$F734` | 121 | `time.asm` (`read_stop_row`, then the clock) | 83 | 38 |
   | `$F735` | `$FCE1` | 1,453 | `basic_io.asm`'s rest, `pool.asm` and fragment B | 163 | 1,290 |
   | `$FCE2` | `$FE40` | 351 | `init.asm` | 351 | 0 |
   | `$FE41` | `$FF47` | 263 | `nmi.asm` and three gaps | 64 | 199 |
   | `$FF48` | `$FFFF` | 184 | `table.asm` and its gap | 150 | 34 |

   The total is 8,192 bytes, of which 5,455 are used and 2,737 free. The region of `$EA87` to `$F6BB` is one span of
   3,125 bytes that holds, in order, `keyboard.asm`, `editor.asm`, `channel.asm`, `serial.asm` and `loadsave.asm`.
   Every anchor that `kernal.md` holds stays, and each region guards its end with `.cerror`.
2. **BASIC's I/O statements go to `$E0F9` to `$E263`, as many as fit, and the rest stay in `basic_io.asm`.** They do
   not fit whole: 405 is 42 more than 363. The gap holds the routines that need a published address first, then
   others that fit, in this order: the wrappers with their error handler, whose first routine is at `$E0F9`, 52;
   `basic_params`, at `$E1D4`, 73; `basic_open` and `basic_close`, with `$E1C1` and `$E1CC` inside them, 93 and 10;
   then `basic_sys` with `sys_back` 44, `basic_quiet` 10 and `basic_save` with `loadsave_error` 21. That is 303 bytes,
   with 60 spare. `basic_verify` and `basic_load`, 102 bytes with no address of their own, stay in fragment B, behind
   the pool's rule that a whole routine moves. #119 places them, and splits `basic_open`'s inline parser so that the
   point a program enters at `$E1C1` and the one at `$E1CC` stand at those addresses; it stops and asks when the
   routines can't hold both.
3. **Fragment A is cut into four pieces, and fragment B gains 303 bytes.** `LOAD`, at its default `$F4A5`, 182 bytes,
   `SAVE`, at `$F5ED`, 125 bytes, and the filename printer, at `$F5C1`, 19 bytes, leave `loadsave.asm`, whose other
   159 bytes, 41 of them messages, stay at `$F1AA`. The free bytes are 604 from `$F249` to `$F4A4`, 102
   from `$F55B` to `$F5C0`, 25 from `$F5D4` to `$F5EC` and 82 from `$F66A` to `$F6BB`: 813. These counts are
   before item 4's pins: `$F13E` and `$F157` lie inside `serial.asm`'s bytes, `$F1CA` and `$F20E` inside the 159 bytes
   at `$F1AA`, and `$F250`, `$F291`, `$F32F`, `$F333` and `$F34A` inside the 604-byte piece, so what stands at them
   takes bytes there and splits those runs. #93 measures each lease against what the pins leave, and stops and asks as
   item 4 says.
   Fragment B has 1,290 free
   bytes, 987 and the 303 that leave `basic_io.asm`. The leases of ADR-1004 hold in them: of fragment A's 790,
   `rs_channel` (280) and `tape_file` (270) go in the 604-byte piece, `tape_motor` (90) in the 102-byte one, and the 150
   of growth in place take the rest, which leaves 23; fragment B has 890 of its 1,290, with 400 spare. A lease may
   move between pieces and fragments, as ADR-1004 allows.
4. **Pins in the span.** The 11 defaults above and `$F5C1` stand at their addresses, each as the routine where
   it fits before the next address and as a 3-byte `jmp` stub where it does not, as ADR-1011 says; a routine that
   would straddle a pin moves whole to `pool.asm`. #93 places the defaults and #119 `$F5C1`. A stub is never put
   inside a routine, and #93 stops and asks when a lease no longer fits the span.
5. **The keyboard keeps `$EA87` to `$ECB6`, 560 bytes.** The scan decodes through `jmp ($028F)`; `$EB48` sets the table
   pointer in `$F5/$F6` from `$028D`, `$EAE0` decodes through it, `$EB81` and `$EBC2` hold the first two tables, 65
   bytes each, and the other two follow. The code that does not fit before `$EB81` follows the tables. #119 places
   `$EAE0`, `$EBC2` and `$EB48`, and #93 writes the vector's default.
6. **The maths routines go where the seam says.** `STOLD` is `$E000`, `RND` `$E097` after 2
   bytes of padding, and `COS` `$E264`, which needs #94's 10 bytes: until it lands, `COS` to `ATN` is 289 bytes and
   overruns `$E37A` by 10, so #95 waits for #94.
7. **The six addresses of ADR-1010 are placed by #119:** `$E0F9`, `$E1C1` and `$E1CC` in item 2, `$EAE0` and `$EBC2`
   in item 5 and `$F5C1` in item 4.

## Options considered

- **Keep each file where it is.** The I/O statements stay in `$F735` to `$F8C9`, and `$E0F9` to `$E263` stays empty. It
  leaves `$E0F9`, `$E1C1`, `$E1CC` and `$E1D4` unserved, since they lie in that gap. Rejected.
- **Move all 405 bytes to the gap.** 42 bytes do not fit, and the gap's own anchors are the published ones: no
  routine can be shortened by 42 without leaving the published order. Rejected.
- **Move `LOAD` and `SAVE` as stubs.** A stub is 3 bytes and leaves the bodies in `loadsave.asm`; it is allowed
  where the routine doesn't fit, and `load` and `save` fit before the next address, so ADR-1011 asks for the routines.
  Rejected, but item 4 allows the stub where #93's measurement says it doesn't fit.
- **Leave the six addresses to a later epic.** ADR-1010 takes them, and the keyboard's vector needs `$EB48`.
  Rejected.

## Consequences

- #119 and #93 place the routines; this record fixes where each region ends. `kernal.md`'s Layout table changes in
  the pull request that moves the first routine, as the repository's design rule says, and not in this one.
- ADR-1004's table of fragments changes. The 218 bytes at `$E2A1` are taken by the maths routines that move up,
  `$E000` to `$E0F8` and `$E0F9` to `$E263` add 71, and fragment B gains 303, so the 510 bytes kept for #12 below
  `$EA87` become 363, and the free bytes in all grow by 156: the 6 of `head.asm`, the 140 that move into BASIC and
  the 10 that #94 frees.
- A pin that costs more than the 23 spare bytes of fragment A moves a lease to fragment B, whose spare is 400 bytes.

## References

- Jim Butterfield, *Machine Language for the Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C,
  pp. 234 to 237, and Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), pp. 59 to 61 and chapter 7,
  read on 2026-12-22 at the addresses
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) gives;
  Nick Hampshire, "Build a Better Basic", *Your Commodore* issue 17, `17-your-commodore-magazine`.
- The build of 2026-12-22 at `04a2b25`: `artifacts/roms/c64.lbl` and the files under `roms/kernal/`.
- Issue #107, #78 and #91, the epic #12 and the research on #91.
