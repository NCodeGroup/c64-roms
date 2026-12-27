# 1007. Counted timings match exactly and timed ones within a tenth

- **Status:** Accepted (amended by 1031)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- [Phase 5](../designs/own-roms.md#rollout-and-phases) of the ROMs' design compares the ROMs' timings with published
  ones on a PAL and an NTSC machine, so each comparison needs one rule for when a timing matches.
- Some published figures are counts a program sets or reads. *Mapping the Commodore 64 & 64C* gives the cursor's
  blink as 20 jiffies (pages 39-40), a held key's first repeat as 22 (page 58), and CIA 1 timer A's latch as 17,045,
  `$4295`, on a machine of 1,022,730 Hz (page 179).
- Other figures are times someone took, and two of them for the same work differ. *Creative Computing* gives its
  benchmark 1 minute 53 seconds on a Commodore 64 (March 1984, page 6), and a forum member who timed the same program
  gives 123 seconds: 9% more.
- Few of these times say whether the machine was PAL or NTSC. Its clock is 0.98525 MHz or 1.02273 MHz (Commodore 64
  Programmer's Reference Guide, page 351), so the same instructions differ by 3.8% between the two.
- Published times of `LOAD` differ less. A straight line fitted to the six COMPUTE! prints for 8 to 122 blocks passes
  within 5% of each of them but the shortest, which is printed as whole seconds and misses it by 9%, and within 4% of
  the C64-Wiki's time for 100 blocks and of a benchmark program's for 177.
- Some tables give times and no source. The row for the Commodore 64 in Wikipedia's table of the Rugg/Feldman
  benchmarks, 1.2 to 119.3 seconds, names no one who took them, and the summary *Personal Computer World* printed of
  these benchmarks in December 1983 (pages 238-241) doesn't list the Commodore 64.

## Decision

A counted figure is matched exactly. A timed figure is matched within 10%. A figure without a source is shown and
judges nothing.

1. **Counted figures** are numbers of jiffies, cycles or a register's value. The ROMs match one only when the number is
   the same, on both machines. A number worked out from a published clock, such as PAL's latch of `$4025`, counts the
   same way.
2. **Timed figures** are everything else: seconds from a stopwatch, a clock or `TI$`. A figure stands for every time
   that is printed the same way: 75 seconds for 74.5 to 75.5, 1:53 for 112.5 to 113.5, and `TI$`'s `000011`, which
   drops the fraction, for 11 up to 12. The ROMs match it when their time is no more than 10% below the lowest of
   those times and no more than 10% above the highest.
3. **PAL and NTSC.** A figure whose source names the machine is judged on that machine, and the other machine's time is
   shown beside it. A figure that names none is judged on both.
4. **What counts as a source.** A figure counts when its source took the time or set the count itself, or names who
   did. Any other figure, such as Wikipedia's row above, is shown and marked as uncited: it gets no verdict, no test
   holds the ROMs to it, and no change to the ROMs rests on it.
5. **What follows from a miss.** A timing that doesn't match is reported as different. It is changed unless a record
   says why the ROMs keep it.

## Options considered

- **One tolerance for every figure:** a tenth of 22 jiffies would pass a key that repeats at 20, a miss that anyone who
  counts sees.
- **One tolerance for each area, such as the disk and BASIC:** the sources are too few in each area to argue a number
  of its own from them.
- **5% for timed figures, from the times of `LOAD` alone:** two published times of one BASIC program differ by 9%, so a
  ROM that matches one would miss the other.
- **Counting an uncited table:** no one can check how it was made, so a miss would say nothing about the ROMs.

The 10% is the 9% between the two times of *Creative Computing*'s benchmark, rounded up. It also covers the 3.8%
between PAL and NTSC for a figure that names neither, and the 4 to 5% between the sources on `LOAD`.

## Consequences

- A story that reports or tests a timing reads its verdict from this record and chooses no tolerance of its own.
- The delay loop on page 89 of the Programmer's Reference Guide, which prints `000011`, is matched by a time from 9.9
  to 13.2 seconds, also when the ROMs print another whole second.
- The Rugg/Feldman benchmarks stay useful to compare one build of the ROMs with another, and prove nothing about a C64
  until a source for a Commodore 64's times is found: a found source needs no change to this record.
- A timing 9% off passes. A closer figure that a program depends on is one someone counts, which rule 1 holds exactly.

## References

Each was read on 2026-12-22.

- Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>.
- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>.
- *Creative Computing*, March 1984, <https://archive.org/details/creativecomputing-1984-03>, and the forum member's
  time, <https://www.madrigaldesign.it/forum/viewtopic.php?t=139>.
- *Personal Computer World*, December 1983, <https://archive.org/details/PersonalComputerWorld1983-12>, and Wikipedia's
  table, <https://en.wikipedia.org/wiki/Rugg/Feldman_benchmarks>.
- The times of `LOAD`: [ADR-1008](1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) names their sources.
- [Issue #100](https://github.com/NCodeGroup/c64-roms/issues/100).
