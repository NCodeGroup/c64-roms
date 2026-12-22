# 1009. The test machine runs the drive at the C64's clock

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- The [test machine](../designs/own-roms/simulator.md#machine) steps the 1541 until its count of cycles reaches the
  C64's, so the drive runs at the C64's clock.
- A 1541 has a clock of its own. Its crystal gives 16 MHz, which a divider by 16 turns into the 1 MHz of its
  microprocessor (1540/1541 Service Manual, "The Clock Circuits"). A C64 runs at 0.98525 MHz on PAL and 1.02273 MHz on
  NTSC (Commodore 64 Programmer's Reference Guide, page 351).
- The test machine's drive is therefore 1.5% too slow beside a PAL C64 and 2.3% too fast beside an NTSC one, its disk
  included, because a byte passes the head after a number of the drive's cycles.
- An experiment on 2026-12-22, with the ROMs of commit `355bcfb`, ran the drive at 1 MHz instead, by stepping it to the
  C64's cycles times 1,000,000 over the C64's clock. `LOAD` of 122 blocks took 84.8 seconds on both machines, in place
  of 86.1 on PAL and 82.9 on NTSC, and of 177 blocks 122.6 in place of 124.5 and 119.9.

## Decision

The test machine keeps one clock for both computers, and each report of a time that the drive takes part in states the
error: up to 1.5% too long on PAL and up to 2.3% too short on NTSC.

The error is stated once beside the times of `LOAD`, which are printed as measured, without a correction. No other
timing of the ROMs that phase 5 compares involves the drive.

## Options considered

- **A clock of its own for the drive:** it takes the error away, and every test of the bus would then convert between
  two units of time, where a delay on one side is compared with a limit on the other. The gain is 2.3% at most, beside
  the 10% that
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) allows a
  timed figure and the 25% that [ADR-1008](1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) allows
  `LOAD`.
- **Correct the measured times by the ratio of the clocks:** part of a `LOAD` waits on the C64 and part on the drive, so
  no single ratio is right.

## Consequences

- A time of `LOAD` that lies within 2.3% of a limit of ADR-1007 can fall on its other side on real machines, as 122
  blocks on NTSC does. ADR-1008 accepts the difference either way, and its own limits lie further off.
- A fault that shows only when the two clocks drift apart stays unseen on the test machine. The try in a real emulator
  that [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md) asks for is where
  it would show.
- A story that needs the drive's time closer than 2.3% gives the drive its own clock and supersedes this record.

## References

Each was read on 2026-12-22.

- 1540/1541 Service Manual (Commodore, November 1985, part number 314002-01), "The Clock Circuits" under "1541 Circuit
  Theory",
  <https://archive.org/details/Service_Manual_1540-1541_Disk_Drive_1985-11_Commodore_PN-314002-01>.
- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>.
- [Issue #100](https://github.com/NCodeGroup/c64-roms/issues/100).
