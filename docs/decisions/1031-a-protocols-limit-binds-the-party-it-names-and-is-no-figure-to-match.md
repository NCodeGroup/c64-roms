# 1031. A protocol's limit binds the party it names and is no figure to match

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1007

## Context

- [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) judges a ROM's timing beside its
  published figure: a counted figure is matched exactly, and a timed one, which is "everything else", within 10%.
- A protocol's published times are neither. The table "Serial Bus Timing" on page 365 of the *Commodore 64 Programmer's
  Reference Guide* gives each time of the bus a minimum, a typical value or a maximum, and each time is taken by one of
  the two parties. Its note 5 sets a minimum of its own, 80 µs for its 60, for an external device that listens.
- Some of these limits are the other party's. A listener has at most 1000 µs to accept a byte, the row "Frame
  Handshake", and "If maximum time exceeded, frame error". The 1541 DOS here, as the talker, waits 1406 cycles for that
  accept. It looks at the port every 21 cycles, and its 49th look, 1014 cycles after its last CLK pull, is the first
  that is sure to see an accept made 1000 cycles after that pull
  ([dos1541.md](../designs/own-roms/dos1541.md#sending-a-byte)). Judged as a figure to match, 1000 µs would make that
  wait a miss.
- Some figures are typical values, which the ROMs' waits pass on purpose. A listener takes a byte for the last one after
  200 µs at least and 250 µs typically. The drive's ROM here counts 296 cycles and the KERNAL 329, so that a talker that
  is a little slow keeps its byte ([iec.md](../designs/own-roms/iec.md#the-c64-listening)). Both are more than 10% over
  250.
- A tenth is too much for a limit. A device that listens and holds its answer to the last byte for 75 µs is within 10%
  of note 5's 80, and is short of what the table asks of it.
- [Issue #109](https://github.com/NCodeGroup/c64-roms/issues/109) asks whether a protocol's limit on the other party,
  such as the 1000 µs, is a figure that a ROM's own timing has to match under ADR-1007.
- [Issue #80](https://github.com/NCodeGroup/c64-roms/issues/80) and
  [issue #148](https://github.com/NCodeGroup/c64-roms/issues/148) set the KERNAL and the drive's ROM beside the table,
  row by row, and each row needs one reading.

## Decision

A protocol's published minimum or maximum is a limit on the party whose time it is, not a figure to match. The rules of
ADR-1007 for counted and timed figures, and its 10%, don't apply to it.

1. **A limit on our own ROM** is kept with no tolerance, on a PAL and an NTSC machine, for the role the ROM has: the
   drive's ROM, an external device, holds its answer to the last byte for note 5's 80 µs, and the KERNAL for the row's
   60. A time on the wrong side is a miss, and rule 5 of ADR-1007 holds for it: it is changed unless a record says why
   the ROMs keep it.
2. **A maximum of the other party's** asks one thing of our ROM: it doesn't give up on that party, or act as if no
   answer came, before the maximum has passed. Where the ROM looks at the port again and again, the look that sees an
   answer made at the maximum has to be among its looks. How much longer it waits is its own choice. A longer wait is no
   miss and needs no record.
3. **A minimum of the other party's** is the shortest time our ROM has to work with: it still reads a byte whose talker
   takes only the minimum.
4. **A typical value** says what a device usually does. It may stand beside the ROM's time, and it judges nothing.
5. **A figure that is no limit** stays under ADR-1007, also where a format or a protocol gives it, such as the 5 bytes
   of a sync mark that [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) takes exactly.

Tests hold the limits of the serial bus, such as those in `tools/roms-kernal-serial.test.mjs` for the KERNAL and in
`tools/roms-dos-bus.test.mjs` and `tools/roms-dos-status.test.mjs` for the drive, and iec.md and dos1541.md describe
them. A limit gets no row in
[timings.md](../designs/own-roms/timings.md) and no verdict from `tools/timings.mjs`, whose verdicts are ADR-1007's. A
time in µs is counted in cycles of the machine that takes it: the C64's clock on PAL or NTSC, and 1 MHz for a 1541,
which the test machine runs at the C64's clock
([ADR-1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md)).

## Options considered

- **Match every published time within 10%:** the drive's accept wait would have to end near 1000 µs, where it drops a
  listener that takes all of its time, and a limit on our own ROM could be missed by a tenth.
- **Leave ADR-1007 as it is and write a record for each longer wait:** a record for each row of the table, for waits
  that no source asks to be shorter.
- **Match the typical values:** a talker or a listener inside its limits is right wherever it stands between them, and a
  ROM that shortened its wait to the typical value would drop the devices that take longer.
- **Say it in iec.md alone:** ADR-1007 would still call the time a timed figure, and the rule holds for any protocol the
  ROMs speak, not for the serial bus alone.

## Consequences

- The drive's 1406 cycles, and the 296 and 329 cycles after which the ROMs take a byte for the last one, stand without a
  record of their own.
- `ACPTR`'s 255 looks at a bit
  ([ADR-1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md)) stay the ROM's own
  figure: the table gives a bit no maximum.
- A story that sets a ROM beside a protocol's table asks of each row whose time it is before it judges, and holds the
  ROM's own limits exactly.
- The verdicts of `node tools/timings.mjs` stay as they are: it measures no limit of a protocol.
- The wrong choice shows as a device that keeps the table and still loses a byte to the ROMs.

## References

- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>: the
  table "Serial Bus Timing" and its notes, page 365, read on 2026-12-27.
- [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md): Counted timings match exactly and
  timed ones within a tenth.
- [ADR-1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md): The test machine runs the drive at the C64's
  clock.
- [ADR-1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md): `ACPTR` counts 255
  looks at each bit and ends a lost byte in a read time-out.
- [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md): A format writes each track in one pass
  and reads it back.
- [Issue #109](https://github.com/NCodeGroup/c64-roms/issues/109).
