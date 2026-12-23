# 1013. BASIC's ROM ends with `SQR` at `$BF71` and a jump to `STOLD`, and the KERNAL's ROM begins with `STOLD`

- **Status:** Accepted (amended by 1024)
- **Date:** 2026-12-22
- **Deciders:** The maintainers
- **Amends:** 1001

## Context

- Microsoft's BASIC is one program in the port, and the C64 splits it over two ROMs: `basic.rom` ends at `$BFFF` and
  `kernal.rom` begins at `$E000`. `SQR`, `FPWRT`, `NEGOP`, `EXPCON` and the first 16 bytes of `EXP` are in the BASIC
  ROM, and the rest of `EXP` and the maths routines after it are in the KERNAL's.
- The published maps put the split there. Leemon says of `EXP`: "This routine is split between the BASIC ROM which ends
  at 49151 ($BFFF) and the Kernal ROM which begins at 57344 ($E000). Therefore, a JMP $E000 instruction is tacked on
  to the end" (*Mapping the Commodore 64*, p. 117), and his table lists `$BF71` `SQR`, `$BF7B` `FPWRT`, `$BFB4`
  `NEGOP`, `$BFBF` `EXPCON`, `$BFED` `EXP` and, at `$E000`, "Continuation of EXP Routine" (pp. 117 and 206).
  Butterfield's Appendix C lists `$BF71`, `$BF7B`, `$BFB4` and `$BFED` and then `$E043`, `$E059` and `$E097` (*Machine
  Language for the Commodore*, pp. 234 and 235). `$BF71`, `$BF7B`, `$BFED` and `$E097` are among the addresses of
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) that the
  ROMs honour; `$E043` and `$E059` come from the maps alone.
- [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) keeps
  BASIC in Microsoft's order, pads it up to each published address and leaves where the seam falls to this record. It
  puts its two helpers, `ERRCLR` (11 bytes) and `LINOUT` (8), in BASIC's free bytes before the seam.
- The build of 2026-12-22 at `04a2b25` has no seam. `roms/c64.asm` assembles `$A000` to `$FFFF` as one program:
  BASIC's code ends at `$BF4E` and is padded with `$AA` to `$C000`, the KERNAL begins at `$E000` with
  `roms/kernal/head.asm`, six bytes
  (`lda #$93`, `jsr $FFD2`, `rts`) that nothing calls and that exist to make `kernal.rom` begin with `$A9 $93 $20`, a
  signature [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md) item 5
  names, and `roms/basic/tail.asm` follows it with 667 bytes, from `SQR` at `$E006` to `ATNCON`'s end at `$E2A0`.
- Measured on the build of 2026-12-22: `SQR` to `EXP` is 124 bytes, which is `$BFED - $BF71`, and `SQR` to `STOLD`,
  the first instruction after `EXP`'s 16 bytes, is 140. The issue's "140 bytes" holds to `STOLD`, not to `EXP`. `EXP`
  multiplies by log 2 of e, adds 80 to the low byte with `adc #80` and ends in `bcc STOLD` and `jsr INCRND`, and
  `STOLD` is `sta OLDOV`, `jsr MOVEF`: bytes `$85 $56 $20 $08 $BC`. `STOLD` to `RND` is 149 bytes, and `RND` to `COS`
  89.
- The only branch that crosses the split is `bcc STOLD` in `EXP`, two bytes (`$90 $03`), which skips the 3-byte
  `jsr INCRND` and so lands on the `jmp` that Leemon says is tacked on. Every other crossing is an absolute `jsr` or
  `jmp`.
- `kernal.rom`'s first three bytes must be among the four that vc64web's `RomFile::signatures` lists:
  `$85 $56 $20`, `$A9 $93 $20`, `$20 $2E $BA` and `$20 $02 $BE`. `ROM_SIGNATURES` in `tools/roms-build.mjs` already
  lists all four, and `BUILT['kernal.rom']` in `tools/roms-signatures.test.mjs` says which one the build has.

## Decision

1. **BASIC's ROM ends with the published split.** `SQR` is assembled at `$BF71`, in Microsoft's order, through the
   16 bytes of `EXP` that end at `$BFFC`, and `$BFFD` to `$BFFF` is `jmp STOLD`. That stretch is 140 bytes, `SQR` to
   `EXP` is 124 of them, and it fills `$BF71` to `$BFFC` exactly, so `FPWRT` stands at `$BF7B`, the constant 1 at
   `$BFE8` and `EXP` at `$BFED`. The `bcc` of `EXP` branches to that `jmp`, through a label of its own, with a comment
   that begins `; C64:`, since Microsoft's code branches to `STOLD`.
2. **The KERNAL's ROM begins with `STOLD` at `$E000`.** `roms/kernal/head.asm` is deleted, and `kernal.rom` begins
   `$85 $56 $20`, the signature that its source lists first. The code keeps Microsoft's order, and the labels `POLYX`
   and `POLY` fall on `$E043` and `$E059`. `RND` stands at `$E097` after 2 bytes of padding, since `STOLD` to `RND` is
   149 bytes and `$E097` is 151 bytes from `$E000`. The 238 bytes from `STOLD` to the byte before `COS`, with that
   padding, lie in `$E000` to `$E0EF`.
3. **BASIC's own code ends by `$BF70`.** The 31 bytes from `$BF52`, where `TIMEND` stands once ADR-1011's stretches
   are placed, to `$BF70` hold
   [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md)'s two
   helpers, 19 bytes, and the rest is padding. A `.cerror` stops the build when BASIC's code runs past `$BF70`, and
   another when the stretch of item 1 runs past `$BFFC`: the stretch has no spare byte, and the ROM's size and
   [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)'s exact slots hold
   either way.
4. **This record amends ADR-1001 item 5.** `kernal.rom` begins with `$85 $56 $20`, where the item says `$A9 $93 $20`.
   Nothing else in ADR-1001 changes: `basic.rom`, `chargen.rom` and `dos1541.rom` keep their signatures, and the build
   still writes no ROM that fails `ROM_SIGNATURES`. `BUILT['kernal.rom']` becomes `'85 56 20'`, and `ROM_SIGNATURES`
   keeps its four entries.
5. **#95 makes the move.** This record changes no code. #95 splits `roms/basic/tail.asm` at `STOLD`, deletes
   `head.asm` and moves the maths routines, and #94 frees the 10 bytes `ATN` needs, as
   [ADR-1012](1012-the-roms-drop-microsofts-hidden-message.md) provides for. The KERNAL's regions are the next record's,
   [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md).

## Options considered

- **Keep `head.asm` and continue `EXP` at `$E006`.** It changes nothing in the build, and it is wrong in three ways:
  `EXP` does not continue at the published `$E000`; the six bytes are dead code that a person reads as part of the
  KERNAL; and `STOLD` then stands at `$E006`, `RND` 149 bytes after it at `$E09B`, 4 bytes past its published
  address, because only 145 bytes lie between `$E006` and `$E097`. Rejected.
- **No split: all of BASIC below `$C000` and the maths in the KERNAL from `$E000`.** It loses `$BF71`, `$BF7B`,
  `$BFE8` and `$BFED`, which published programs use, and it moves `SQR` and `EXP` away from the code they are
  documented with. Rejected.
- **Cut at another instruction.** The published ROM's own `jmp $E000` is at `$BFFD`, and Leemon names it, so any other
  cut moves `EXP`'s continuation off the one address the books give for it. Rejected.
- **Keep `A9 93 20` and put the `jmp` stub in the KERNAL.** The signature then costs 6 bytes at `$E000` and the
  distances of item 2 stop holding. Rejected.

## Consequences

- `basic.rom`'s last 143 bytes and `kernal.rom`'s first 240 hold the maths routines in the published places. The KERNAL
  holds 146 bytes less code, the 6 of `head.asm` and the 140 that move into BASIC's ROM, and of the 249 bytes of
  `$E000` to `$E0F8`, 238 are code, 2 are padding before
  `RND` and 9 are free.
- A test of the seam reads `kernal.rom`'s first three bytes, the `jmp` at `$BFFD` and the label addresses that the
  build writes to `c64.lbl`; #95 writes it.
- `docs/designs/own-roms/basic.md` and `kernal.md` describe the seam in their Layout sections, and #93 and #95 change
  them with the code, as [docs/designs/own-roms.md](../designs/own-roms.md) says.

## References

- Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE! Books, 1984), pp. 117 and 206, read on 2026-12-22,
  <https://archive.org/details/Compute_s_Mapping_the_Commodore_64>; Jim Butterfield, *Machine Language for the
  Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C, pp. 234 and 235,
  <https://archive.org/details/Machine_Language_for_the_Commodore_Revised_and_Expanded_Edition>.
- The build of 2026-12-22 at `04a2b25`: `roms/c64.asm`, `roms/kernal/head.asm`, `roms/basic/tail.asm`,
  `tools/roms-build.mjs` and `tools/roms-signatures.test.mjs`; labels from `artifacts/roms/c64.lbl`.
- Issue #107 and the research on #91.
