# 1042. buffer_take moves behind read_stop_row, so tape_file has its 270 bytes

- **Status:** Accepted (amended by 1060)
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1004, 1033

## Context

- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) leases 270 bytes to
  `tape_file`, the tape's file layer, and places a lease just before its region's next anchor.
  [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which gives the tape's read
  path its leases, has `SAVE` fill 201 of them and the read of a block some of the rest: a draft fills 242 in all.
- In the build of 2026-12-27 at `0fd016f`, the serial bus starts at `$EF0E`, and `line_ended`, the 61 bytes that end a
  line, stands between `tape_file`, at `$EDD9`, and that start. So the lease has room for 248 bytes there.
- `buffer_take`, 30 bytes, takes a character out of the keyboard buffer. Line input, `GETIN` and SHIFT with RUN/STOP
  call it. It has no published address, and no figure of the design counts its cycles.
- The lease is 22 bytes short there ([issue #226](https://github.com/NCodeGroup/c64-roms/issues/226)). Outside the
  leases' pieces and the room that ADR-1033 keeps for growth between the channels' routines, the free pieces that hold
  as many there are 40 bytes at `$E23C`, behind BASIC's `SAVE`, 29 at `$F5D0` and 32 at `$F69C`, behind the filename
  printer and `save`, 38 at `$F6C7`, behind `read_stop_row`, and 28 at `$FE4A`, in the NMI entry. Fragment B holds its
  1,170 bytes of leases in the 1,220 from `$F81E` to `$FCE1`, which leaves 50.
- [ADR-1038](1038-open-and-close-return-240-when-rs-232s-buffers-move-the-top-of-memory.md), by which `OPEN` and
  `CLOSE` return 240 when RS-232's buffers move the top of memory
  ([issue #234](https://github.com/NCodeGroup/c64-roms/issues/234)), counts on 6 of those 50 for BASIC's part.
- Item 2 of ADR-1004 has the 38 bytes at `$F6C7` stay free. None of the published addresses that
  [#12](https://github.com/NCodeGroup/c64-roms/issues/12) places lies in them. That epic is closed on 2026-12-27, and
  item 4 of [ADR-1025](1025-the-interrupt-runs-the-decks-motor-while-a-key-is-down.md), which has the interrupt run
  the deck's motor, has item 2 keep no bytes for it.

## Decision

`buffer_take` stands at `$F6C7`, in `roms/kernal/time.asm`, and `tape_file` is the last of `roms/kernal/editor.asm`,
right before the serial bus, with room for its 270 bytes.

1. **`buffer_take` takes 30 of the 38 bytes behind `read_stop_row`.** What item 2 of ADR-1004 says of four further
   fragments, that they stay free, holds for the 2 and 28 bytes and not for these 38. Of the 34 at `$FF5E`, 5 stay free:
   [ADR-1022](1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md), which places the
   serial bus, has `cint` stand at `$FF5B` itself, in the other 29.
2. **`line_ended` stands before `tape_file`.** The lease is the last code before the anchor, as item 1 of ADR-1004 says,
   so a story that fills it moves no other routine. A `.cerror` before the anchor fails the build when the lease has
   room for fewer than 270 bytes, whichever of the two sides takes them.
3. **ADR-1033's tables take these values.** In its item 1, the piece of `tape_file` is `$EDF8`-`$EF0D`, 278 bytes, for
   the lease's 270. In its item 3, these rows stand in place of the ones with 61 and 57 bytes:

   | Bytes | Where | For |
   | --- | --- | --- |
   | 8 | `$EF06`-`$EF0D`, behind `tape_file` | The serial bus's start, or the growth of `editor.asm` |
   | 50 | Fragment B, behind its leases | 6 for BASIC's part of ADR-1038, the rest spare |
   | 8 | `$F6E5`-`$F6EC`, behind `buffer_take` | Spare |

   Its other rows, its leases' sizes and what each story has stay.

## Options considered

- **`line_ended` in another piece.** No free piece without a lease holds 61 bytes, and fragment B has 50. Rejected.
- **`line_ended` shortened by 11 bytes, in fragment B.** It would take all 50 spare bytes there, ADR-1038's 6 among
  them. Rejected.
- **`buffer_take` in fragment B.** It would leave 20 of the 50 bytes, 14 beside ADR-1038's 6, while the 38 at `$F6C7`
  serve nobody. Rejected.
- **`buffer_take` at `$E23C` or `$F69C`.** The 40 and 32 bytes there are what BASIC's I/O statements and the KERNAL's
  `SAVE` have to grow in, while `read_stop_row` is 11 bytes that need no growth. Rejected.
- **Smaller routines of line input in the room between the channels' routines.** ADR-1033 keeps that room for the
  devices' checks there. Rejected.
- **The serial bus further up.** `getin` stands at `$F13E`, 8 bytes behind the serial bus's end, so it can move up by 8
  bytes where 22 are missing. Rejected.
- **Leave the lease at 248 bytes.** The draft of the read path would have 6 to grow. Rejected.

## Consequences

- The read of a block, [#162](https://github.com/NCodeGroup/c64-roms/issues/162), has the 69 bytes of `tape_file` that
  ADR-1033 counts for it.
- The serial bus's code can start up to 5 bytes further down, at `$EF09`, before one of its branches crosses a page, and
  the 8 bytes behind the lease hold that.
- A change that makes `editor.asm`'s code more than 8 bytes longer fails the build, and its story moves a routine.

## References

- [Issue #226](https://github.com/NCodeGroup/c64-roms/issues/226).
- `artifacts/roms/c64.lst` and `artifacts/roms/c64.lbl`, which `./build/build.ps1` writes, of the build at `0fd016f` and
  of that build with these moves: the `.fill` lines at `$E000` and above give the free bytes, and the labels the places.
