# 1017. LISTEN keeps a read time-out, so LOAD and VERIFY report it

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers
- **Amends:** 1016

## Context

- `ACPTR` ends a byte that doesn't come with status bits 1 and 6 and returns 13
  ([ADR-1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md) gives each bit 255
  looks at the port). `LOAD`'s loop ends on bit 6, so a read time-out after a file's two address bytes ends it as the
  last byte of a whole file does.
- `LOAD` then closes the file, and the close begins with a `LISTEN`. `LISTEN` clears bits of the status, so that what
  it reports is its own listener's. A `LISTEN` that clears bit 1 leaves 64, the status of a whole file, and BASIC has
  nothing to report. ADR-1016 names that case under its Consequences and leaves what `LOAD` reports to a story of its
  own.
- The *Commodore 64 Programmer's Reference Guide* lists `LOAD`'s errors on page 286 as 0, 4, 5, 8, 9 and what `READST`
  returns, and `READST`'s bit 1 on page 292 as "Time out read" on the serial bus.
- BASIC's `LOAD` takes any status bit but 6 for `?LOAD ERROR`. A `VERIFY` sets bit 4 on a difference. The 13 of a read
  time-out differs from memory unless memory holds 13 there.
- Fragment A, where `serial.asm` and `loadsave.asm` lie, has 5 spare bytes beside what the tape and RS-232 lease
  (ADR-1016, item 5).

## Decision

`LISTEN` clears status bits 0 and 7 and keeps the others, bit 1 among them, so the read time-out that ends a `LOAD` or
a `VERIFY` is in the status when the KERNAL returns.

1. **The KERNAL's `LOAD`** returns a file cut short with carry clear, X and Y after the last byte it stored, the 13 of
   the time-out, and status bits 1 and 6. A program that calls `$FFD5` tells it from a whole file with `READST`.
2. **BASIC's `LOAD`** ends in `?LOAD ERROR`, before it sets the end of the program or runs it.
3. **BASIC's `VERIFY`** ends in `?VERIFY ERROR` on status bit 4 or bit 1, whatever memory holds where the lost byte
   goes.
4. **A time-out in one of the two address bytes** is error 4, `FILE NOT FOUND`: a drive that has no such file sends
   nothing, and the KERNAL can't tell the two apart.

## Options considered

- **`LOAD` keeps bit 1 itself,** by saving the status before the close and putting the bit back after it: about 10
  bytes in `loadsave.asm`, where fragment A has 5 spare. `LISTEN`'s mask costs none.
- **`LISTEN` clears nothing but bit 7:** a write time-out, bit 0, would stay in the status of a later write that
  succeeds. Bit 1 never says that of a write: it is always beside bit 6, which `LISTEN` keeps for the same close.
- **`LOAD` returns carry set and an error number:** the published numbers for `LOAD` have none for a file cut short, and
  the published place for it is `READST`.
- **`LOAD` sets bit 4 when a `VERIFY` ends in a time-out:** it costs bytes in fragment A, and a program that reads `ST`
  couldn't tell a difference from a time-out. BASIC's test of two bits costs none.

## Consequences

- After a read time-out, status bit 1 stays beside bit 6 over a `LISTEN`, so a `PRINT#` or a `CLOSE` leaves `ST` at 66.
  `TALK`, `OPEN`, `LOAD` and `SAVE` set the status to 0. `chrin` reads the bus only while the status is 0, and bit 6
  keeps it from reading in the same cases.
- RESTORE with the STOP key up can cut a `LOAD` short, as ADR-1016 says, and the `LOAD` then ends in `?LOAD ERROR`.
- The change moves no code and takes no byte, so the regions of
  [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) and the 5 spare bytes of
  fragment A stay.
- `LISTEN` clears bit 0 before the close of a `SAVE`, so a write time-out in a `SAVE` leaves no sign.
  [Issue #85](https://github.com/NCodeGroup/c64-roms/issues/85), which has `SAVE` notice a device that stops accepting
  bytes, decides that.

## References

- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>,
  pages 286 and 292, read on 2026-12-22.
- [Issue #128](https://github.com/NCodeGroup/c64-roms/issues/128).
- `listen` in `roms/kernal/serial.asm`, `basic_verify` in `roms/kernal/basic_io.asm`, and the tests "a LOAD that a read
  time-out cuts short ends in ?LOAD ERROR" and "a VERIFY that a read time-out cuts short ends in ?VERIFY ERROR where
  memory holds 13" in `tools/roms-dos-files.test.mjs`.
