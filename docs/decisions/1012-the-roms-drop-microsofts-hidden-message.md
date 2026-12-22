# 1012. The ROMs drop Microsoft's hidden message

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- Microsoft's BASIC source, which `vendor/ms-basic/m6502.asm` holds byte for byte, has a hidden message. `WAIT a,m` with
  no third operand jumps to `ZSTORD`, which goes back to the ordinary wait unless the address `a` is 6502. Then `ZSTORD`
  writes ten bytes to memory from `$8000`, `m` times over, each byte masked with 63. The ten bytes follow `SINCON`'s six
  coefficients, and masked and read from the last to the first they are the screen codes of `MICROSOFT!`. On a PET the
  memory from `$8000` is the screen; on a C64 it is RAM.
- The source builds `ZSTORD` only for the PET configuration, `REALIO=3`: for any other, `ZSTORDO=STORDO` sends the
  branch to the ordinary `WAIT` code (`vendor/ms-basic/m6502.asm`, lines 4832 to 4939). The ten bytes sit in the
  `ADDPRC` table of the source's constants, outside that condition. The port to `roms/basic/` forces `REALIO=3`
  and flattens the conditions, so both are assembled.
- `ZSTORD` is 41 bytes, between `FSUBT` and `FADD`. The published distance from `FSUBT` (`$B853`) to `FADD` (`$B867`) is
  20, which is exactly the code without `ZSTORD`. The ten bytes sit between `SINCON` and `ATN`, whose published
  addresses `$E2EF` and `$E30E` are 31 apart, the six 5-byte coefficients and the 1-byte count, with no byte to spare.
  So a C64's BASIC V2 holds neither the routine nor the bytes. Leemon's *Mapping the Commodore 64* in its 1984 and 1987
  editions, Butterfield's *Machine Language for the Commodore* and the *Commodore 64 Programmer's Reference Guide* don't
  describe the message, by a case-insensitive search of their text for "WAIT 6502", "Microsoft", "hidden", "secret
  message" and "Easter".
- The built ROMs have the routine and the bytes, and the distances are 61 and 41 against the published 20 and 31.
  Neither can stay where it is: `ZSTORD` is 41 bytes over between `FSUBT` and `FADD`, and the ten bytes put `ATN`
  10 bytes late.
- The design wants BASIC V2's behaviour and entry points
  ([goal G5](../designs/own-roms.md#goals-and-non-goals)), and its provenance rules keep Microsoft's code where
  Commodore kept it ([provenance](../designs/own-roms.md#provenance)).
- No test runs `WAIT 6502` or reads the ten bytes. The one `WAIT` test is `WAIT 198,1`.

## Decision

The ROMs drop the hidden message: neither `ZSTORD` nor its ten bytes is in them. #94 makes the change, with a
`; C64:` comment on each part:

1. In `FNWAIT`, `beq ZSTORD` becomes `beq STORDO`, the branch Microsoft's own source takes for every other
   configuration. X is 0 there, so `WAIT a,m` with two operands waits as it does on a C64.
2. The `ZSTORD` routine is deleted, and so are the ten bytes after `SINCON`'s coefficients in `tail.asm`. The header
   of `tail.asm`, which calls its lines unchanged, names that change.
3. The distances then are as published: `FSUBT` to `FADD` 20, `SINCON` to `ATN` 31, `TWOPI` to `ATN` 41. The change
   frees 41 bytes in the BASIC ROM and 10 in the KERNAL ROM.
4. #94 adds a test that, after `POKE 6502,1`, `WAIT 6502,1` returns at once and leaves `$8000` to `$800A` unchanged.
   `basic.md` says that the message is not in the ROMs.

Built and tested in a copy of the repository on 2026-12-22 with this change, the distances above hold and the
project's tests pass.

## Options considered

- **Drop it (chosen):** the published distances leave no room for it, a C64 doesn't have it, and Microsoft's own
  source leaves it out of every build but the PET's.
- **Move it:** the routine and the bytes could go to BASIC's or the KERNAL's free bytes, with a `jmp` from `FNWAIT`
  and a `lda` that reaches the bytes. It adds behaviour a C64's BASIC doesn't have, which G5 asks the ROMs not to
  add, and the free bytes are the ones the other stories pad with and place routines in. It saves no published
  address.
- **Keep it where it is:** `FADD` and the routines after it in BASIC miss their published addresses by 41 bytes, and
  `ATN` and the routines after it by 10.
- **Keep it behind a build switch:** the port has no switch, since it flattens Microsoft's conditions, and one would
  be a second configuration to build and test for a message no C64 shows.

## Consequences

- `WAIT 6502,x` is an ordinary `WAIT`, as on a C64.
- `roms/basic/` differs from Microsoft's source in two more places, each marked `; C64:`. Microsoft's copyright
  notice and licence stay in `roms/NOTICE.md`, whose terms don't require the message.
- #94 and #95 place the arithmetic and `ATN` without the 41 and 10 bytes, and the 41 bytes freed in BASIC are room for
  the padding and the helpers of
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md).
- A program that reads the bytes after `SINCON` finds `ATN`'s code there, as it does on a C64.

## References

- [Issue #106](https://github.com/NCodeGroup/c64-roms/issues/106) and the stories that make the change:
  [#94](https://github.com/NCodeGroup/c64-roms/issues/94) and [#95](https://github.com/NCodeGroup/c64-roms/issues/95).
- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md), which
  says which addresses count, and
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md), which
  shortens six stretches.
- The research on #91, read on 2026-12-22:
  [the layout as built](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369007), which measures
  the routine and the bytes, and
  [the facts checked against the sources](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369399),
  which searches the books.
- [docs/designs/own-roms.md](../designs/own-roms.md), [basic.md](../designs/own-roms/basic.md#source) and
  [roms/NOTICE.md](../../roms/NOTICE.md).
- Microsoft's 6502 BASIC repository, `microsoft/BASIC-M6502` on GitHub, which `vendor/ms-basic/README.md` pins.
- The published addresses, read on 2026-12-22: Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984),
  chapter 5, `$B82D` to `$B867`, and chapter 7, `$E2E0` to `$E33E`,
  <https://archive.org/details/Compute_s_Mapping_the_Commodore_64>; Jim Butterfield, *Machine Language for the
  Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C,
  <https://archive.org/details/Machine_Language_for_the_Commodore_Revised_and_Expanded_Edition>. Searched for the
  message: *Mapping the Commodore 64 and 64C* (COMPUTE!, 1987),
  <https://archive.org/details/Compute_s_Mapping_the_64_and_64C>, and the *Commodore 64 Programmer's Reference Guide*
  (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>.
