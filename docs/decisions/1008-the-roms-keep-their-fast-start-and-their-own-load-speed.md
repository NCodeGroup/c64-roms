# 1008. The ROMs keep their fast start and their own LOAD speed

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) says when a
  timing matches its published figure, and that a record says why the ROMs keep one that doesn't. Three timings need
  such an answer. The ROMs' times below are the test machine's, at commit `355bcfb`.
- **Reset.** The ROMs show `READY.` 0.07 seconds after a reset. The one published figure found is that a C64 "powers on
  and is ready to accept input in approximately 2 seconds" (*An After Life User's Guide to the C64*).
- **`LOAD` from a 1541.** The published times, and the ROMs' from the RETURN key to the next `READY.`:

  | Blocks | Published | Source | PAL | NTSC |
  | --- | --- | --- | --- | --- |
  | 8 | 7 s | COMPUTE!, April 1985 | 6.6 s | 6.4 s |
  | 31 | 21 s | COMPUTE!, April 1985 | 22.6 s | 21.7 s |
  | 100 | 64.77 s, on a 1541-II | C64-Wiki | 70.8 s | 68.2 s |
  | 122 | 75 s | COMPUTE!, April 1985 | 86.1 s | 82.9 s |
  | 177 | 111.5 s, on an NTSC C64 | CBM Disk Transfer Benchmark | 124.5 s | 119.9 s |

  Only the 122 blocks on PAL miss their figure by ADR-1007's rule, by three seconds, and the ROMs are slower on every
  long file.
- The time of a `LOAD` isn't one number on a C64 either. COMPUTE! says that "results with different disk drives may
  vary", the C64-Wiki gives 300 to 500 bytes a second as normal for the disk drive and about 400 for the 1541, and
  the benchmark's author loads the same 177 blocks from a 1581 in 88.6 seconds.
- **The interrupt's length.** No source found says how many cycles the KERNAL's interrupt takes on a C64: not *Mapping
  the Commodore 64 & 64C*, not the Programmer's Reference Guide.

## Decision

The ROMs keep their fast start and the speed of their `LOAD`, and the interrupt's length is reported without a target.

1. **Reset to `READY.`** stays as fast as the ROMs make it. No delay is added to reach 2 seconds. The report shows the
   published figure and says that the ROMs are faster by choice. A test may hold only that `READY.` comes within
   2 seconds.
2. **`LOAD`'s speed** stays as it is where it differs. The report gives each time its verdict by ADR-1007 and says that
   a difference is accepted. A test holds `LOAD` of 8, 31 and 122 blocks, on both machines, within 25% of COMPUTE!'s
   times: 5.25 to 8.75 seconds, 15.75 to 26.25 and 56.25 to 93.75. The 25% is the C64-Wiki's 300 to 500 bytes a
   second around its 400.
3. **The interrupt's length** is measured and reported, with no key down and with one held, on both machines. It has no
   verdict and no test, and phase 5 doesn't ask the ROMs to match one.

## Options considered

- **Wait at reset until 2 seconds have passed:** everyone who starts the ROMs would wait for nothing, for a figure its
  source calls approximate and counts from the power switch, not from the reset.
- **Bring `LOAD` within ADR-1007's 10%, or closer:** no program can depend on how long `LOAD` takes, because a C64 runs
  the same program from a 1541, a 1581 or another device, each at its own speed. The way there is shorter waits on the
  serial bus, which the KERNAL shares with every drive and printer, so the change would risk what works for a
  difference of a few seconds in a long load.
- **Leave `LOAD` without a limit:** a change that made it far slower would pass every test.
- **Drop the interrupt's length from the report:** a program that adds its own code to the interrupt has the rest of the
  jiffy, so the number is worth knowing without a figure to compare it with.

## Consequences

- No story of phase 5 redesigns the serial bus or the drive for speed. A story that makes `LOAD` faster needs a reason
  of its own, and stays within the bus's limits in [iec.md](../designs/own-roms/iec.md).
- A person who loads a long program waits up to about 15% longer than COMPUTE!'s times: 11 seconds more for 122 blocks
  on PAL.
- The wrong choice shows as a program that fails because the start or a `LOAD` takes a time it doesn't expect. Its case
  goes into the tests, and a record that supersedes this one sets the target.
- A published length of a C64's interrupt, once found, is a counted figure under ADR-1007, and a record of its own says
  whether the ROMs match it.

## References

Each was read on 2026-12-22.

- *An After Life User's Guide to the C64*, <https://c64os.com/c64os/afterlifeguide/>.
- "TurboDisk", COMPUTE!, issue 59, April 1985, page 86,
  <https://www.atarimagazines.com/compute/issue59/turbodisk.php>.
- C64-Wiki, "Schnelllader", <https://www.c64-wiki.de/wiki/Schnelllader>.
- CBM Disk Transfer Benchmark, which times the KERNAL's `LOAD` by the CIA's time-of-day clock,
  <https://www.obliterator918.com/dtb/>.
- [ADR-1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md), on the error in the ROMs' times above.
- [Issue #100](https://github.com/NCodeGroup/c64-roms/issues/100).
