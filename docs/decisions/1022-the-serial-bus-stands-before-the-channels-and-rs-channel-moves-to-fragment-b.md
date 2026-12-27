# 1022. The serial bus stands before the channels, and rs_channel moves to fragment B

- **Status:** Accepted (amended by 1032, 1033 and 1036)
- **Date:** 2026-12-22
- **Deciders:** The maintainers
- **Amends:** 1004, 1011, 1015, 1016

## Context

- [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) puts `channel.asm`,
  `serial.asm` and `loadsave.asm`, in that order, in `$EDDA` to `$F6BB`, 2,274 bytes, and its item 4 pins the defaults
  of 11 vectors there, which are the published defaults of
  [ADR-1014](1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md). Two of them,
  `$F13E` and `$F157`, lie inside the bytes its table gives `serial.asm`.
- The three files take 1,479 bytes: 473, 521 and 485. 795 are free, which
  [ADR-1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md) counts before the pins
  and calls fragment A.
- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) leases 790 bytes of fragment
  A: `rs_channel` 280, `tape_file` 270, `tape_motor` 90 and 150 for growth in place. A lease may move between pieces and
  fragments, and ADR-1015 says that a pin that costs more than the spare moves one to fragment B.
- The figures of [iec.md](../designs/own-roms/iec.md#the-c64-listening) count the serial bus's cycles, and a branch
  taken across a page costs one more. Whether one is depends on where the code stands.
- `clrchn` takes 28 bytes, and 23 lie from `$F333` to `$F34A`.
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) puts a stub
  at `$F333` that leads to the routine in `kernal/pool.asm`.
- `RESTOR` at `$FD15` leaves 6 bytes unused before it and takes 10 more to write `$028F`, and reset's region, `$FCE2` to
  `$FE42`, has 2 to spare.

## Decision

1. **The serial bus stands at `$EF24`, before the channels.** Its 521 bytes end at `$F12C`. With this code no branch
   crosses a page while its first byte is at `$EF24` to `$EF2D`, so the figures of `iec.md` hold. A change that makes
   the code longer or shorter moves that range: the story that makes it finds the new one and moves the anchor. The
   span holds `keyboard.asm`, `editor.asm`, `serial.asm`, `channel.asm` and `loadsave.asm`, in that order.
2. **The channels, `LOAD` and `SAVE` stand at their pins,** and the routines without a published address fill the room
   behind them. `CLALL`'s 4 bytes go on into the stub at `$F333`. The free bytes of the span are:

   | From | To | Bytes | Behind |
   | --- | --- | --- | --- |
   | `$EDDA` | `$EF23` | 330 | `editor.asm` |
   | `$F12D` | `$F13D` | 17 | `serial.asm` |
   | `$F14A` | `$F156` | 13 | `getin` |
   | `$F1A0` | `$F1C9` | 42 | `chrin` and `clrchn` |
   | `$F1E7` | `$F20D` | 39 | `chrout` |
   | `$F244` | `$F24F` | 12 | `chkin` |
   | `$F280` | `$F290` | 17 | `chkout` |
   | `$F310` | `$F32E` | 31 | `close`, `find_file` and `io_error` |
   | `$F336` | `$F349` | 20 | The stub `clrchn_entry` |
   | `$F44E` | `$F4A4` | 87 | `open` and what `LOAD` and `SAVE` share |
   | `$F55B` | `$F5EC` | 146 | `load` |
   | `$F693` | `$F6BB` | 41 | `save` and the messages |

   They add up to 795. The filename printer, 19 bytes, moves from the room behind `open` to `$F5C1` with #119, which
   cuts the 146 bytes into 102 and 25 and makes the 87 into 106.
3. **`tape_file` takes the 330 bytes at `$EDDA`, and `rs_channel` moves to fragment B,** beside `rs_io` and `rs_nmi`.
   `tape_motor` goes behind `load`, before `$F5C1`, and the growth in place behind the routine that grows. That is 510
   of the 795 bytes, and 285 stay spare, in pieces of 106 bytes at most.
4. **Fragment B holds 1,170 bytes of leases, and the 60 that
   [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md) takes.** Of its
   1,290 bytes 60 stay spare. It has 987 until #119 moves 303 bytes of BASIC's I/O statements out of it, which hold the
   890 and the 60 but not `rs_channel` too: a story that builds it before #119 lands puts its routines, each whole, in
   the pieces of item 2, or waits for #119.
5. **`clrchn` stands behind `chrin`, not in `kernal/pool.asm`,** where it would take 28 of fragment B's bytes.
6. **`cint` stands at `$FF5B` itself,** 32 of the 37 bytes up to `$FF80`, with no `jmp` to it there. Reset's region has
   24 bytes free, 6 before `$FD15` and 18 before `$FE43`, and `$FF7B` to `$FF7F` are 5.
7. **The totals of ADR-1015's table become 5,480 bytes used and 2,712 free,** 7 bytes more than ADR-1016 gives: 10 for
   `$028F`, less the 3 of the `jmp` to `cint`. Its other rows, pins and anchors stay.

## Options considered

- **The serial bus right behind the editor, at `$EDDA`.** It leaves the longest piece whole, 347 bytes, but the wait for
  a bit's CLK low crosses a page there, and each of its looks takes a cycle more than `iec.md` says. Rejected.
- **The serial bus at `$EE24`, the first place where no branch crosses a page.** It leaves pieces of 74 and 273 bytes:
  `tape_file` would have 3 bytes to grow, against 60. Rejected.
- **The serial bus at `$EEB3`, with the page offset of `$EFB3` in ADR-1015's table.**
  It leaves pieces of 217 and 130 bytes, and neither big lease fits. Rejected.
- **The serial bus's routines spread over the pieces.** It would make one piece hold both leases, and each routine's
  branches would need their own check. Rejected while fragment B has room.
- **Stubs at the defaults, with the bodies in the pool.** ADR-1011 allows a stub only where the routine doesn't fit, and
  the bodies would take fragment B's bytes. Rejected.

## Consequences

- #88 finds one piece for `tape_file`, and #90 finds `rs_channel` beside its other routines in fragment B.
- Fragment B is nearly full: 60 bytes for whatever outgrows its lease, and then ADR-1004's order of capabilities to
  drop.
- #119 places the filename printer at `$F5C1` with the room it needs.
- A change that lets a branch of `serial.asm` cross a page fails the test "no branch of the serial bus crosses a page"
  in `tools/roms-kernal-serial.test.mjs`, and its author moves the anchor into the new range.

## References

- Issue [#93](https://github.com/NCodeGroup/c64-roms/issues/93), and
  [kernal.md](../designs/own-roms/kernal.md#layout), which gives each region.
- [ADR-1014](1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md): the defaults.
- The build of 2026-12-22 with these moves: the `.fill` lines of `artifacts/roms/c64.lst` give the free bytes, and the
  branches' addresses there, shifted to each start from `$EDDA` to `$EF35`, the range of item 1.
