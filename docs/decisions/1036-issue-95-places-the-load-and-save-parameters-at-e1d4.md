# 1036. Issue #95 places the LOAD and SAVE parameters at $E1D4

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1015, 1022

## Context

- A program calls `$E1D4` to read a file's name, device and secondary address after a `SYS`. The routine there is
  `basic_params`, 73 bytes, in `roms/kernal/basic_params.asm`.
- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) shares the
  addresses out among the stories of epic [#12](https://github.com/NCodeGroup/c64-roms/issues/12). It gives
  [#95](https://github.com/NCodeGroup/c64-roms/issues/95) 12 of the 87 that programs use, a count that holds only
  with `$E1D4` among them. The story that takes `$E0F9`, `$E1C1`, `$E1CC`, `$EAE0`, `$EBC2` and `$F5C1`,
  [#119](https://github.com/NCodeGroup/c64-roms/issues/119), gets no other address there.
- The two issues say the same: the body of #95 names `$E1D4`, and the body of #119 doesn't.
- [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) doesn't. Its item 2
  moves 303 bytes of BASIC's I/O statements to `$E0F9` to `$E263`, `basic_params` among them, and says "#119 places
  them", while its item 7 gives #119 the six addresses and not `$E1D4`. Item 4 of
  [ADR-1022](1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md) follows item 2:
  it has #119 move all 303 bytes out of fragment B.
- Pull request [#156](https://github.com/NCodeGroup/c64-roms/pull/156), which closes #95, holds the change that
  places `basic_params`. Pull request [#172](https://github.com/NCodeGroup/c64-roms/pull/172), which closes #119,
  holds the one that moves the other I/O statements there.
- [addresses.md](../designs/own-roms/addresses.md) and `tools/addresses.mjs` give each address one story, and the
  annex says that a row which differs from the records is wrong.

## Decision

#95 places `basic_params` at `$E1D4`, and #119 places the rest of the 303 bytes that item 2 of ADR-1015 moves to
`$E0F9` to `$E263`.

1. **"#119 places them" in item 2 of ADR-1015 leaves out `basic_params`.** The item's order, sizes and addresses
   stay, and so do the six addresses that its item 7 gives #119.
2. **The 303 bytes leave `basic_io.asm` in two parts:** 73 with #95 and 230 with #119. So in item 4 of ADR-1022,
   fragment B has 987 bytes until #95 moves its 73, then 1,060 until #119 moves its 230. The totals of ADR-1015 and
   ADR-1022 stay.
3. **`$E1D4` has one story, #95,** in `addresses.md` and in `tools/addresses.mjs`.

## Options considered

- **Give `$E1D4` to #119.** The annex, the table and the body of #119 would name a story whose change doesn't place
  it, and ADR-1010's count of 12 for #95 would be wrong. Rejected.
- **Change the body of an issue alone.** Both bodies agree with ADR-1010, and ADR-1015 would still say otherwise.
  Rejected.
- **Leave the disagreement as a note in the annex's row.** Every reader of the row would have to settle it again.
  Rejected.

## Consequences

- The row of `$E1D4` cites its sources alone, and `tools/addresses.test.mjs` holds its story to the table's.
- No routine, address or byte of the ROMs depends on this record: it says whose work `$E1D4` is, not where it lies.

## References

- [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md): The ROMs
  honour the published addresses that programs use and every vector's default.
- [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md): The KERNAL's
  regions hold the published addresses and add up to 8192 bytes.
- [ADR-1022](1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md): The serial bus
  stands before the channels, and `rs_channel` moves to fragment B.
- [Issue #138](https://github.com/NCodeGroup/c64-roms/issues/138), which asks for this record, and the issues
  [#95](https://github.com/NCodeGroup/c64-roms/issues/95) and
  [#119](https://github.com/NCodeGroup/c64-roms/issues/119), read on 2026-12-27.
