# 1011. A routine starts at its published address and BASIC's six long stretches are shortened

- **Status:** Accepted (amended by 1022 and 1024)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- A routine reaches its published address in one of two ways: its code starts there, or a `jmp` there leads to it. The
  addresses to reach are those of
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md).
- BASIC keeps Microsoft's order of routines, and the labels that match a published address stand in the published
  order ([basic.md](../designs/own-roms/basic.md#source)). Where a stretch of routines is shorter than the published
  distance, padding fills the difference. BASIC has 177 free bytes, and padding up to every matched published address
  takes about 75 of them, in 14 places (an estimate from the label table, assuming each long stretch is cut by exactly
  its excess).
- Six stretches are longer than the published distance, 19 bytes in all. Measured on the code at `roms/basic/` on
  2026-12-22, the published distance and the built length of each are:

  | Stretch | Published | Built | Excess | Placed by |
  | --- | --- | --- | --- | --- |
  | `ERROR` to `READY` | 61 | 68 | 7 | #96 |
  | `IMAIN` to `ICRNCH` | 249 | 253 | 4 | #96 |
  | `PTRGET` to `N32768` | 282 | 284 | 2 | #97 |
  | `AYINT` to `GIVAYF` | 466 | 467 | 1 | #97 |
  | `GETBYT` to `GETNUM` | 77 | 78 | 1 | #97 |
  | `LINPRT` to `FOUT` | 16 | 20 | 4 | #94 |

- In five of them the excess lies in a narrower place: between `ERROR` and `ERRFIN`, between `INLIN` and `CRUNCH`,
  between `PTRGET` and `ISLETC`, between `FCERR` and `UMULT`, and between `STRVAL` (`VAL` plus 8) and `GETNUM`. In
  `LINPRT` to `FOUT` it lies throughout.
- In the KERNAL, some published addresses lie close together: `CLALL` (`$F32F`) is 4 bytes before `CLRCHN` (`$F333`),
  which is 23 bytes before open (`$F34A`), where `clrchn` takes 28, and the published error handler's address `$E38B`
  has 9 bytes of room, while BASIC's own `IERROR` is in the BASIC ROM.
- A routine can be reached by `jmp` from a published address only if every use that is shown enters at its first
  byte. A published address inside a routine, such as `$A447` or `$A486`, is entered in the middle.

## Decision

A routine starts at its published address, and BASIC's six long stretches are shortened, not moved.

1. **A routine's code starts at its published address.** BASIC keeps Microsoft's order and is padded up to each address:
   with `$AA`, the BASIC ROM's own fill, where the code before the gap doesn't run into it, and with `nop` (`$EA`) where
   it does. The build fails when the code before an address passes it, as `anchor` in `roms/c64.asm` does.
2. **A `jmp` at a published address is allowed only where both of these hold:** every use shown for the address enters
   at its first byte, as a `jsr`, a `jmp` or a vector's default, and the routine doesn't fit before the next published
   address or its region. The KERNAL's tight places are such addresses: `CLRCHN` at `$F333`, with 23 bytes for a routine
   that takes 28, holds a stub that leads to the routine in `kernal/pool.asm`, and `IERROR`'s default `$E38B`, with 9
   bytes of room, holds one that leads to `IERROR` in BASIC. A stub is never used for an address inside a routine, such
   as `$A447` (`ERROR` plus 16), `$A7E7` (`IGONE` plus 3) or `$AE8D` (`IEVAL` plus 7), or for a constant, which a
   program reads and doesn't call. Which routine goes to the pool and where each region ends is for the records of #107.
3. **A branch that the padding puts out of reach becomes the opposite branch over a `jmp`,** with a `; C64:` comment
   that says why. The stories that place the neighbours find each such branch. Measured on the build of 2026-12-22, `bcs
   ISVAR` reaches 122 of the 127 bytes a branch can span, so padding of more than 5 bytes between it and `ISVAR` puts it
   out of reach.
4. **Each of the six stretches is shortened as follows.** Every change to Microsoft's code carries a `; C64:` comment
   and is described in `basic.md` by the story that makes it. Each was built and tested in a copy of the repository on
   2026-12-22: with all six, every one of the six distances above holds, `ERROR` to `READY` leaving one byte of
   padding, and the project's tests pass. The story that makes a change measures it again.
   - **`ERROR` to `READY`, 7, shortened, #96.** The eleven bytes in `IERROR` after its `txa` and `bmi READY` that clear
     the channels, `txa`, `pha`, `jsr $FFCC`, `pla`, `tax`, `lda #0` and `sta CHANNL`, become `jsr ERRCLR`, 3 bytes. The
     first `txa` leaves the error number in the accumulator, so `ERRCLR` needs none. `ERRCLR` is `pha`, `jsr $FFCC`,
     `pla`, `tax`, `lda #0`, `sta CHANNL`, `rts`, 11 bytes, behind `TIMEND` at `$BF52`, where the published ROM leaves
     `$BF52` to `$BF70`, 31 bytes counting both ends, unused. The stretch is 60 bytes, and the padding takes its 61st.
     Two more bytes lie on the stack while `CLRCHN` runs. Moving `IERROR` out, 47 bytes, doesn't work: `$A447` and
     `$A462` lie inside it, and the published addresses must hold code that a program enters there. The story arranges
     and tests the code at `$A447` and `$A462`, and stops and asks the maintainers when the stretch can't hold them.
   - **`IMAIN` to `ICRNCH`, 4, shortened, #96.** `INCHR` and `INCRTS`, `jsr CQINCH` and `rts`, 4 bytes, are deleted
     and `INLINC` calls `CQINCH` itself. `INCHR` has no other caller. Two fewer bytes lie on the stack. The stretch is
     249 bytes, so `CRUNCH` can stand at `$A579`.
   - **`PTRGET` to `N32768`, 2, shortened, #97.** `lda #255` and `sta VALTYP` become `dec VALTYP`, since `stx VALTYP`
     has set it to 0 and nothing in between writes it. The accumulator isn't `$FF` after it, and the next
     routine, `TURNON`, starts with `txa`. The stretch is 282 bytes.
   - **`AYINT` to `GIVAYF`, 1, shortened, #97.** `lda #0`, `tay` and `sta CURTOL+1` become `ldy #0` and
     `sty CURTOL+1`; the accumulator is dead after them. The stretch is 466 bytes.
   - **`GETBYT` to `GETNUM`, 1, shortened, #97.** `lda #0` becomes `tya`, since `ldy #0` earlier in `VAL` set the Y
     register to 0 and nothing in between writes it. The stretch is 77 bytes and `VAL` still sets the flags as before.
   - **`LINPRT` to `FOUT`, 4, shortened, #94.** `jsr FOUT` and the two loads of the address `FBUFFR+1` become
     `jsr LINOUT`, 3 bytes. `LINOUT` is `jsr FOUT`, the two loads, `rts`, 8 bytes, behind `ERRCLR`. The stretch is
     16 bytes.
5. **Four further stretches, 12 bytes in all, are not touched.** The error texts (5), `END` to `CONT` (2),
   `LET` to `PRINT#` (3) and `EXIGNT` to `NEXT` (2) are long only against addresses that
   [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) doesn't take.
   A record that takes one of those addresses says how its stretch is cut: the text of `ERM30`, 5 bytes, moves out
   with no `jmp`; the `ldx #0` in `END` to `CONT`, 2 bytes, is dead code; `TIMNUM` to `GOTNUM`, a net 12 bytes,
   moves for `LET` to `PRINT#`; the `TRYAGN` text, 19 bytes, moves for `EXIGNT` to `NEXT`. Each but the last was
   measured the same way. The line feeds that `basic.md` keeps in the two texts stay.

## Options considered

- **A `jmp` at every address:** 3 bytes at every address, a hop that adds 3 cycles to every call, and no way to reach a
  constant or a point inside a routine. Where padding is free, the code simply starts there.
- **Move code out of the long stretches instead of shortening it:** a move out of a routine needs a `jmp` or a `jsr` to
  its other place, and each block that is large enough has a branch that crosses its edge or holds a published address.
  Moving the 47 bytes of `IERROR` strips `$A447` and `$A462` of their code. The shortenings keep Microsoft's order and
  every fall-through.
- **Shorten `ERROR` to `READY` in place:** the measured candidates, such as dropping the second `txa`, clearing the
  channel with `ldy`, and doubling the error number earlier, save 5 of the 7 and change what the X register holds
  during `CRDO`, so the helper wins.
- **Shorten `LINPRT` to `FOUT` with `tya`:** `FOUT` returns the buffer's address in the A and Y registers, so Y already
  holds what the second load gives and `tya` stands for the first, which saves 3, one short.
- **Reorder BASIC to fit every address:** breaks the fall-throughs and the published order, and needs `jmp` between
  routines.

## Consequences

- #94, #95, #96 and #97 place their routines with this record and
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md): padding
  and the six changes in BASIC, and in the KERNAL the stubs and the pool, which #107's regions bound.
- The six changes are invisible to a program except in the stack's depth: two bytes more while `CLRCHN` runs in `ERROR`
  and while `FOUT` runs in `LINPRT`, two fewer while `CQINCH` runs in `INLIN`.
- `ERRCLR` and `LINOUT` have no published address and no program calls them.
- `ERROR` to `READY` has one spare byte. With the change, `$A447` falls on the `asl a` that starts the message-table
  lookup, 16 bytes after `ERROR`: the `jmp ($0300)`, `txa`, `bmi`, `jsr ERRCLR`, `jsr CRDO`, `jsr OUTQST` and `txa` take
  them. #96 reads the page of the article that enters there, arranges `IERROR` so that `$A447` and `$A462` hold what
  that program expects, and stops and asks when the stretch can't hold them. The record that answers amends this one.
- The two helpers use 19 of the 31 bytes, `$BF52` to `$BF70` counting both ends, that the published ROM leaves unused.
  Where #107 puts the seam, the helpers go in BASIC's other free bytes, behind `TIMEND`.
- The tests of #92 hold each placed label to its address, so a change that moves one by a byte fails.

## References

- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md), which says
  which addresses count, and [ADR-1012](1012-the-roms-drop-microsofts-hidden-message.md), which drops the hidden
  message that makes two more stretches long.
- [Issue #106](https://github.com/NCodeGroup/c64-roms/issues/106) and the stories that place the stretches:
  [#94](https://github.com/NCodeGroup/c64-roms/issues/94), [#96](https://github.com/NCodeGroup/c64-roms/issues/96)
  and [#97](https://github.com/NCodeGroup/c64-roms/issues/97).
- The research on #91, read on 2026-12-22:
  [the layout as built](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369007), which measures the
  stretches, and
  [the facts checked against the sources](https://github.com/NCodeGroup/c64-roms/issues/91#issuecomment-7937369399).
- [docs/designs/own-roms.md](../designs/own-roms.md), [basic.md](../designs/own-roms/basic.md#layout) and
  [kernal.md](../designs/own-roms/kernal.md#layout), which describe the layout, and `roms/c64.asm`, which holds
  `anchor`.
- The published distances come from the maps cited in ADR-1010, read on 2026-12-22: Sheldon Leemon, *Mapping the
  Commodore 64* (COMPUTE! Books, 1984), chapters 5 and 7,
  <https://archive.org/details/Compute_s_Mapping_the_Commodore_64>, and Jim Butterfield, *Machine Language for the
  Commodore* (Revised and Expanded Edition, Brady, 1986), Appendix C,
  <https://archive.org/details/Machine_Language_for_the_Commodore_Revised_and_Expanded_Edition>. `GETBYT`'s `$B79E` is
  the one address that comes from elsewhere: it is in neither map, and both give `$B79B`, where the `jsr CHRGET` before
  `GETBYT` stands. Mark Greenshields' *40 Best Machine Code Routines for the 64* and Neil Boyle's "Improving the SYS
  Command", both cited in ADR-1010, call `$B79E`.
