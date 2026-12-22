# C64 ROMs: the Timings

An annex of [the ROMs' design](../own-roms.md). It lists each timing of the ROMs beside its published figure, with the
figure's source, what the ROMs measure and the verdict. `node tools/timings.mjs` measures them on the
[test machine](simulator.md), PAL and NTSC, and prints the same rows; run `./build/build.ps1` before it.

## Verdicts

[ADR-1007](../../decisions/1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) says when a timing
matches: a figure someone counted is matched by the same number only, and one someone timed within 10% of the times its
text stands for. The report prints one of these:

| Verdict | Means |
| --- | --- |
| matches | Every measured value is within the rule |
| differs | At least one isn't |
| differs, with a reason | The ROMs keep the difference, for the reason of the decision record it names |
| no published figure | No source was found, so the value is only reported |

## Figures

The measured values were taken on 2026-12-22. They change with the ROMs' code, the interrupt's lengths most of all:
`node tools/timings.mjs` prints the current ones.

Each row holds on both machines, unless it names one. Where the measured values of a row aren't all the same, it gives
the most frequent one, then the lowest and the highest.

| Timing | Published | Source | Measured | Verdict |
| --- | --- | --- | --- | --- |
| Reset to `READY.`, seconds | about 2 | [After Life](#sources) | 0.07 | differs: faster by choice, [ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) |
| CIA 1 timer A's latch, NTSC | `$4295` | [Mapping](#sources), page 179 | `$4295` | matches |
| CIA 1 timer A's latch, PAL | `$4025` | [worked out](#the-clock) from the PAL clock | `$4025` | matches |
| Clock, jiffies a minute | 3600 | [Mapping](#sources), locations 160-162, page 30: 60 a second | 3600 | matches |
| Cursor blink, jiffies a change | 20 | [Mapping](#sources), location 205, pages 39-40 | 20 | matches |
| Held key, jiffies to its first repeat | 22 | [Mapping](#sources), location 652, page 58 | 22 | matches |
| Held key, jiffies between later repeats | 4 | [Mapping](#sources), location 651, page 58 | 4 | matches |
| Interrupt with no key down, cycles, PAL | - | none found | 180 (180 to 235) | no published figure |
| Interrupt with no key down, cycles, NTSC | - | none found | 180 (173 to 235) | no published figure |
| Interrupt with SPACE held, cycles | - | none found | 1382 (1375 to 1439) | no published figure |
| `LOAD` of 8 blocks, seconds, PAL | 7 | [COMPUTE!](#sources) | 6.60 | matches |
| `LOAD` of 8 blocks, seconds, NTSC | 7 | [COMPUTE!](#sources) | 6.36 | matches |
| `LOAD` of 31 blocks, seconds, PAL | 21 | [COMPUTE!](#sources) | 22.58 | matches |
| `LOAD` of 31 blocks, seconds, NTSC | 21 | [COMPUTE!](#sources) | 21.75 | matches |
| `LOAD` of 122 blocks, seconds, PAL | 75 | [COMPUTE!](#sources) | 86.09 | differs: accepted, [ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) |
| `LOAD` of 122 blocks, seconds, NTSC | 75 | [COMPUTE!](#sources) | 82.94 | matches |
| `LOAD` of 8 blocks, jiffies `TI` loses, PAL | - | [C64-Wiki](#sources): "a small number", no count | 65 | no published figure |
| `LOAD` of 8 blocks, jiffies `TI` loses, NTSC | - | [C64-Wiki](#sources): "a small number", no count | 63 | no published figure |

`tools/timings.test.mjs` holds the latch, the clock and the blink to their figures on both machines and `LOAD` to
[its limits](#load), and `tools/roms-kernal-keyboard.test.mjs` holds a held key's repeats. No test holds the
interrupt's length, which changes with the code of the interrupt, or the jiffies `TI` loses: the report gives today's.

## What Is Measured

Every row starts from a machine whose `READY.` has just shown after a reset. Only the rows of `LOAD` have a drive.

- **Reset to `READY.`:** the time from the reset until the screen shows `READY.`, in cycles over the machine's clock:
  985,248 Hz on PAL and 1,022,730 Hz on NTSC. The published "approximately 2 seconds" is read as 1.5 to 2.5 seconds.
- **The latch:** the value the KERNAL wrote to `$DC04` and `$DC05`.
- **The clock's rate:** the time in which `$A0`-`$A2` counts 300 jiffies, worked out for a minute and rounded to a whole
  jiffy. A minute shows an error that a second hides: a latch 2 cycles too long is still 60 jiffies a second, and is
  3,599 a minute.
- **The blink:** the jiffies between nine changes of the character at the cursor.
- **The repeats:** SPACE is held at the prompt, and each change of the cursor's column counts as a character entered.
  The first repeat counts from the character that the key enters as it goes down.
- **The interrupt's length:** the CPU's cycles from taking the interrupt to the end of its `RTI`, for 240 interrupts,
  four seconds of them. The cycles the VIC-II takes from the CPU to draw the screen aren't counted. The longer ones
  flip the cursor or enter a character.
- **`LOAD`'s time:** `LOAD"*",8,1` is typed at the prompt, and the time runs from the moment the editor takes RETURN
  until the next `READY.` with the cursor below it. The file is the only one on the disk, its blocks are full, and the
  bytes after its two-byte load address are zeros, which hold no BASIC line, so nothing but `LOAD` takes time.
- **The jiffies `TI` loses:** the time of the same `LOAD` in jiffies of the timer, less those `$A0`-`$A2` counted,
  rounded to a whole jiffy.

### The clock

*Mapping the Commodore 64 & 64C* gives the latch as 17,045, `$4295`, on a machine of 1,022,730 Hz, for an interrupt
"approximately" every 1/60 second. A PAL machine's clock is 985,248 Hz, which the book rounds to 985,250: a sixtieth of
either is 16,420.8 cycles, so the nearest latch is 16,421, `$4025`. The test machine's timer takes one cycle more than
its latch from one interrupt to the next, so its clock counts 3,599.7 jiffies a minute on PAL and 3,599.9 on NTSC, which
is 3,600 to the nearest one.

### LOAD

[ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) keeps the ROMs' own `LOAD`
speed and sets limits 25% below and above COMPUTE!'s times. The test fails outside them, on either machine:

| Blocks | COMPUTE!'s time | Limits |
| --- | --- | --- |
| 8 | 7 seconds | 5.25 to 8.75 seconds |
| 31 | 21 seconds | 15.75 to 26.25 seconds |
| 122 | 75 seconds | 56.25 to 93.75 seconds |

The test machine runs the drive at the C64's clock, not at a 1541's 1 MHz, so the measured times are up to 1.5% too long
on PAL and up to 2.3% too short on NTSC
([ADR-1009](../../decisions/1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md)).

`TI` stands still in one wait before the file's first byte, so a longer file loses no more jiffies. Once the drive has
the name it opens the file, and `TALK`'s command byte waits until the drive takes it. The KERNAL serves no interrupt
from there until a byte is sent, as [iec.md](iec.md) says of a talker, so the clock counts one jiffy for the whole wait.

## Adding a Timing

A timing is an entry of `TIMINGS` in `tools/timings.mjs`: its name, its figure for each machine that has one, made with
`counted` or `timed`, a function that measures it, and, when it needs the drive, one that makes the disk. It gets a row
in [the table](#figures) with its source and a line under [What Is Measured](#what-is-measured). The date above the
table is that of every measured value in it, so measure them all again and change it too.

## Sources

Read on 2026-12-22.

- **Mapping:** Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>.
- **After Life:** *An After Life User's Guide to the C64*, <https://c64os.com/c64os/afterlifeguide/>: a C64 "powers on
  and is ready to accept input in approximately 2 seconds".
- **COMPUTE!:** "TurboDisk", COMPUTE!, issue 59, April 1985, page 86,
  <https://www.atarimagazines.com/compute/issue59/turbodisk.php>: the times of a normal `LOAD` from a 1541.
- **C64-Wiki:** "TI", <https://www.c64-wiki.com/wiki/TI>: "when communicating over the IEC bus, a small number of
  jiffies will be lost".
