# 1032. ACPTR reads the port once a look, so it sees a CLK of 60 µs

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1016, 1022

## Context

- The table "Serial Bus Timing" on page 365 of the *Commodore 64 Programmer's Reference Guide* lets a talker hold CLK
  low for 20 µs before a bit, Ts, and high for 20 µs, Tv. Its note 4 asks 60 µs at least of Tv for an external device
  that talks, and the table marks the note at Ts. Jim Butterfield gives the reason: the C64's video chip "may interrupt
  the processor for 42 microseconds at a time".
- 60 µs are 59.1 cycles on a PAL machine and 61.4 on an NTSC one. The screen's stop takes 40 of them on the test
  machine, so `ACPTR` sees each CLK level of such a talker only when 19 cycles hold a whole look and the way to it.
- [ADR-1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md) has a look read `$DD00`
  until two reads agree, which takes 19 cycles with 4 between the reads. It lists one read a look, 13 cycles, among its
  options, and leaves the length of a look to issue
  [#80](https://github.com/NCodeGroup/c64-roms/issues/80).
- The waits for CLK low before the first bit look every 33 cycles, and after the EOI answer the first look comes 22
  cycles after DATA's release.
- With these looks, on 2026-12-27, a talker with 60 µs of Ts and of Tv had 99 of 1,512 bytes misread on PAL with the
  screen on, one byte sent at each cycle of the 8 lines between two stops for each of three values, and 96 of 1,512
  last bytes on PAL and of 1,560 on NTSC. With the screen off none was.
- The same table gives the talker 60 µs at most, Try, from the end of the EOI answer to its CLK pull. A wait of 40 µs
  behind a look every 27 cycles took 105 to 118 cycles, and up to 158 with the stop.

## Decision

`ACPTR` looks at the port with one read, and the KERNAL pulls CLK as soon as it sees the EOI answer end.

1. **A look at a bit is one read:** 13 cycles while `ACPTR` waits for CLK high and 11 while it waits for CLK low. The
   read that sees CLK high has the bit too: the talker set DATA 20 µs or more before, so the read can't fall between
   the two lines' changes. This changes item 1 of ADR-1016: a bit's 255 looks take 2,805 to 3,315 cycles, about 2.7 to
   3.4 ms, and longer where the screen stops the CPU. The count of 255, the time-out, the released DATA and the
   unlimited wait before a byte stay.
2. **The wait for the first CLK pull is 30 looks, 11 cycles apart:** 329 cycles from the first look to giving up, the
   same as 10 looks 33 cycles apart. Status bit 6 is set while the EOI answer holds DATA, and the first look after the
   answer comes 12 cycles after DATA's release. The hold stays 102 cycles.
3. **`TKSA` keeps a loop of its own** for the turnaround, 255 looks, 33 cycles apart, so a talker has 8,414 cycles to
   take its role.
4. **The talker pulls CLK in line** behind a look every 7 cycles at the end of the EOI answer: 12 to 18 cycles after it,
   and 58 at most with the screen's stop.
5. **`serial.asm` takes 512 bytes,** 9 fewer than ADR-1022 counts, `$EF24` to `$F123`, and 26 bytes are free behind it,
   `$F124` to `$F13D`. No branch crosses a page while its first byte is at `$EF1F` to `$EF28`, so the anchor stays at
   `$EF24`. The other pieces, pins and leases of ADR-1022 stay.
6. **With the screen on, `ACPTR` needs 60 µs of each level.** A CLK pull of 20 µs can lie inside one stop, where no
   program sees it. With the screen off it reads a talker with 20 µs of Ts. ADR-1031, by which a protocol's limit
   binds the party it names, has a ROM read a talker that takes only its minimum. Every talker the KERNAL hears is an
   external device, and this record reads note 4 as that talker's minimum for Ts and for Tv: the note's text names Tv,
   and the table marks it at Ts.

## Options considered

- **Two reads that agree, called less often or unrolled.** The look in line takes 19 cycles and needs 4 more for its
  second read, where a 60 µs level leaves 19 on PAL. Rejected.
- **The screen off, or its stops held back, while a byte comes.** It would read a Ts of 20 µs too, and a program's
  screen would flicker or jump at each byte. No published description has the KERNAL do that. Rejected.
- **Ready for data only right behind a stop.** The table lets a talker wait 200 µs before a byte's first bit, so a byte
  of the shortest bits lasts longer than the 504 cycles from one stop to the next. Rejected.
- **A shorter wait behind the slow look after the EOI answer.** A look of 27 cycles, the pull's 16 and the stop pass
  59 cycles without any wait. Rejected.
- **A count of 512 looks, so a bit keeps its 4,845 cycles.** It takes a second register or a zero-page byte. 2,805 cycles
  are nearly twice the 1,438 for which the 1541 DOS here holds the bus after a byte nobody takes, and more than the
  1,000 µs the table gives a listener to accept one, so the bus is still free when `ACPTR` returns. Rejected.

## Consequences

- Every device that keeps to note 4 is read whatever the beam does: 1,870 mixes of Tne, Try, Ts and Tv at and above the
  limits, each at every cycle between two stops, gave no wrong byte on the test machine on 2026-12-27.
- A look trusts one read, so a level that shows for one read is taken. On this bus only a device that breaks the table
  makes one.
- A read time-out after the RESTORE key's NMI hides a bit comes 1.5 to 2 ms sooner than with looks of 19 cycles.
- `tools/roms-kernal-serial-timing.test.mjs` holds the KERNAL to the table, and fails when a delay leaves its limit.
  [iec.md](../designs/own-roms/iec.md) lists each time, under "The Published Timings".

## References

Each was read on 2026-12-27.

- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>:
  the table "Serial Bus Timing", its drawing and its notes, page 365.
- Jim Butterfield, "How The VIC/64 Serial Bus Works", *COMPUTE!* issue 38 (July 1983), page 180,
  <https://archive.org/details/1983-07-compute-magazine>.
- [ADR-1031](1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md): A protocol's limit binds
  the party it names and is no figure to match.
- [Issue #80](https://github.com/NCodeGroup/c64-roms/issues/80).
