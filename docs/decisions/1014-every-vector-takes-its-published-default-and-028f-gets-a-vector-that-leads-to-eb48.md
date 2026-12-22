# 1014. Every vector takes its published default, Butterfield's where the maps differ, and `$028F` gets a vector

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) has the ROMs
  hold every vector's published default, and leaves to this record which default a vector takes where the maps differ
  and what to do about a vector the ROMs don't have. #93 writes the KERNAL's defaults through `RESTOR`, #96 BASIC's
  `$0300` to `$0308` and #97 its `$030A`, `$0311`, `$0003` and `$0005`.
- The KERNAL's vectors are `$0314` to `$0333`. `restor` copies 16 words from `vector_defaults` in
  `roms/kernal/init.asm`: `$EA31`, `$FE66`, `$FE47`, the project's own `open`, `close`, `chkin`, `chkout`, `clrchn`,
  `chrin` and `chrout`, `$F6ED`, `getin`, `clall`, `$FE66`, `load` and `save`. The tests check `$0314`, `$0316`,
  `$0318`, `$031A` and `$0328` only.
- Butterfield's Appendix C (p. 196) lists every default, and Leemon's *Mapping the Commodore 64* lists them on
  pp. 73 to 76. The two agree on the 14 vectors from `$0314` to `$032E`, `$EA31` to `$FE66`. They differ on the last
  two: Butterfield gives `$0330` (`LOAD`) `$F4A5` and `$0332` (`SAVE`) `$F5ED`, and Leemon gives `$F49E` and `$F5DD`
  on pp. 76, 231 and 245. His addresses are 7 and 16 bytes below Butterfield's. Neither book says why.
- In this project the jump table's `LOAD` and `SAVE` entries lead to `load_entry` and `save_entry`
  (`roms/kernal/loadsave.asm`), which store X and Y in zero page and jump through `($0330)` or `($0332)`. A default
  at such an entry would jump to itself. The defaults are the separate routines `load` (182 bytes) and `save`
  (125 bytes) behind them. That the two published addresses are such entries is this project's inference, drawn from
  the distances: no source says it.
- BASIC's vectors are `$0300` to `$030B`, set from `basic_vectors` in `roms/kernal/basic_init.asm`. Leemon gives
  the defaults on pp. 68 to 70: `$0300` `IERROR` `$E38B`, `$0302` `IMAIN` `$A483`, `$0304` `ICRNCH` `$A57C`, `$0306`
  `IQPLOP` `$A71A`, `$0308` `IGONE` `$A7E4` and `$030A` `IEVAL` `$AE86`. His example on p. 68 prints `$A43A` for
  `$0300`, the instruction after `jmp ($0300)`; p. 69 gives `$E38B`. The build has `$A439`, `$A488`, `$A585`,
  `$A723`, `$A7EC` and `$AE79`, which are Microsoft's routines at the port's addresses.
- `$0310` to `$0312` is the `USR` jump: `$4C` and `FCERR`. Butterfield (p. 196) gives `$B248`, `ILLEGAL QUANTITY`;
  Leemon names the error and no address. The build has `FCERR` at `$B218`.
- `$0003` and `$0005` are `ADRAY1` and `ADRAY2`. BASIC itself calls neither: a program, such as a `USR` routine,
  reaches them with `jmp ($0003)` and `jmp ($0005)`. Leemon gives `$B1AA` and `$B391` (pp. 8, 72 and 105), and says
  what they do: `$0003` turns FAC1 into a signed 16-bit integer, with the high byte in A and the low in Y, and
  `$0005` does the opposite. The port's `AYINT`
  leaves its result in `FACMO` (`$64`, high) and `FACLO` (`$65`, low) and loads neither A nor Y, so a program that
  does `jsr` through `$0003` and uses A and Y gets nothing. `GIVAYF` takes A as the high byte and Y as the low, as
  Leemon says, and the build has it at `$B362`.
- `$028F` and `$0290` are `KEYLOG`, the keyboard decode vector. Leemon says the keyscan routine "jumps through this
  RAM vector", and that the routine it points to, at `$EB48`, "looks at the value of the SHIFT flag at 653 ($28D)",
  and stores the address of the table to use at `$F5` (pp. 59 and 220). Butterfield (p. 195) calls the vector
  "Keyboard table setup pointer" and gives no address. The ROMs have no such vector: the scan chooses its table by
  branching on `$028D` and indexes with `scan_control,y` and its three siblings, and `$F5` and `$F6` are free.
  Leemon's type-in program "64word" (pp. 59 to 61) points `$028F` at its own routine, builds `$F5/$F6` = `$EBC2` and
  ends with `jmp $EB48` and `jmp $EAE0`.
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) took `$EAE0`
  and `$EBC2` because of it, and the program does not work without the vector.

## Decision

Every vector below holds the default in its row, and `restor` or the BASIC start-up writes it. `RESTOR` writes the 16
KERNAL vectors and, after #93, `$028F` too.

| Vector | Name | Default | Source | Story |
| --- | --- | --- | --- | --- |
| `$0003` | `ADRAY1` | `$B1AA` | Leemon pp. 8 and 105 | #97 |
| `$0005` | `ADRAY2` | `$B391` (`GIVAYF`) | Leemon p. 8 | #97 |
| `$0300` | `IERROR` | `$E38B` | Leemon p. 69 | #96 |
| `$0302`, `$0304`, `$0306`, `$0308` | `IMAIN`, `ICRNCH`, `IQPLOP`, `IGONE` | `$A483`, `$A57C`, `$A71A`, `$A7E4` | Leemon pp. 68 to 70 | #96 |
| `$030A` | `IEVAL` | `$AE86` | Leemon p. 70 | #97 |
| `$0310` to `$0312` | `USR` jump | `$4C`, `FCERR` at `$B248` | Butterfield p. 196 | #97 |
| `$028F` | `KEYLOG` | `$EB48` | Leemon pp. 59 and 220 | #93, #119 |
| `$0314`, `$0316`, `$0318` | IRQ, BRK, NMI | `$EA31`, `$FE66`, `$FE47` | both maps | #93 |
| `$031A`, `$031C`, `$031E`, `$0320` | `OPEN`, `CLOSE`, `CHKIN`, `CKOUT` | `$F34A`, `$F291`, `$F20E`, `$F250` | both maps | #93 |
| `$0322`, `$0324`, `$0326` | `CLRCHN`, `CHRIN`, `CHROUT` | `$F333`, `$F157`, `$F1CA` | both maps | #93 |
| `$0328`, `$032A`, `$032C`, `$032E` | `STOP`, `GETIN`, `CLALL`, user | `$F6ED`, `$F13E`, `$F32F`, `$FE66` | both maps | #93 |
| `$0330`, `$0332` | `LOAD`, `SAVE` | `$F4A5`, `$F5ED` | Butterfield p. 196 | #93 |

1. **The 16 KERNAL vectors take the published defaults.** Where the maps differ, on `$0330` and `$0332`, the default is
   Butterfield's, `$F4A5` and `$F5ED`: a default at an entry that jumps through the vector would jump to itself, and
   the distances say that Leemon's `$F49E` and `$F5DD` are such entries. A routine, or a stub that leads to it where
   [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) allows
   one, stands at each default. The jump table's `LOAD` and `SAVE` entries keep leading to `load_entry` and
   `save_entry`, and `$F49E` and `$F5DD` get no place of their own, as ADR-1010 says of the jump table's other
   targets.
2. **`$028F` becomes a vector.** `$028F/$0290` holds `$EB48`. The keyboard scan decodes a key through `jmp ($028F)`.
   `$EB48` sets the table up: it reads `$028D`, picks the unshifted, shifted, Commodore or control table and stores
   its address in `$F5/$F6`. `$EAE0` decodes through `($F5)`, so a program that sets the vector and the pointers, as
   "64word" does, takes over the decode. #93 writes the default and #119 places `$EB48`, `$EAE0`, `$EBC2` and the
   tables, reshaping `roms/kernal/keyboard.asm`; the region stays 560 bytes, as
   [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) says. `$F5` and
   `$F6` are the KERNAL's, as the memory map has them, and no other routine takes them.
3. **`$0003` holds `$B1AA`, and `$B1AA` is an 8-byte routine of its own.** It is `jsr AYINT`, `lda FACMO`,
   `ldy FACLO`, `rts`, and it stands before `INTIDX`: ADR-1011 puts `AYINT` at `$B1BF`, 13 bytes after `INTIDX` here
   and in the published ROM, so `INTIDX` stands at `$B1B2` and the routine ends just before it. #97 places it and the
   constant `N32768`.
4. **`$0005` holds `GIVAYF`.** It is `$B391` once #97 has placed it, and it needs no routine of its own.
5. **The BASIC vectors hold Microsoft's routines at the published addresses.** `$0300` holds `$E38B`, a stub with 9
   bytes of room that leads to `IERROR`, as ADR-1011 says; the p. 68 example is not a default. `$0310` is `$4C` and
   `$0311/$0312` hold `FCERR`'s published `$B248`.
6. **No vector is left without a default.** `$028F`, which the ROMs lack, and `$0003`, whose `AYINT` does not return
   A and Y, each have a row, as every other vector does. A test for each row reads the vector after reset and after
   `RESTOR` and compares it with the row; #92 writes them from `addresses.md`.

## Options considered

- **Leemon's `$F49E` and `$F5DD` for `LOAD` and `SAVE`.** Both maps print them, and a program that reads the vector
  sees them. They would jump from the vector to the entry code that calls through it, which is an endless loop in
  this project's `LOAD` and `SAVE`. Rejected, since nothing shows a program using them.
- **A default of the project's own choosing.** It breaks a program that hooks `$0330` and chains with `jmp $F4A5`.
  Rejected.
- **No `$028F` vector, and no `$EAE0` and `$EBC2`.** It leaves the "64word" program unserved, although ADR-1010 took
  both addresses for it. Rejected.
- **Make `$028F` a vector that no code reads.** A program that sets it gets nothing, and the point of the vector is to
  have the scan jump through it. Rejected.
- **`ADRAY1` pointing at `AYINT`.** Its result is in `FACMO` and `FACLO`, not in A and Y as Leemon's contract has
  it. Rejected for the wrapper.

## Consequences

- #93 writes 17 defaults, #96 five, #97 `$030A`, `$0311`, `$0003` and `$0005`, and #119 places `$EB48`.
- The scan's jump through `$028F` costs 5 cycles in each pass that decodes a key. The interrupt's length is reported
  with no target, as
  [ADR-1008](1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) says.
- A `LOAD` default of `$F4A5` makes `$F4A5` and `$F5ED` anchors in the KERNAL, which
  [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) cuts into the free
  bytes of [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md)'s first fragment.

## References

- Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), pp. 8, 59 to 61, 68 to 76, 105, 220, 231 and
  245, and Jim Butterfield, *Machine Language for the Commodore* (Revised and Expanded Edition, Brady, 1986),
  Appendix C, pp. 195 and 196, read on 2026-12-22 at the addresses
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) gives.
- The build of 2026-12-22 at `04a2b25`: `roms/kernal/init.asm`, `roms/kernal/basic_init.asm`,
  `roms/kernal/keyboard.asm`, `roms/kernal/loadsave.asm` and `roms/basic/basic.asm`; `AYINT` and `GIVAYF` there.
- Issue #107 and the research on #91.
