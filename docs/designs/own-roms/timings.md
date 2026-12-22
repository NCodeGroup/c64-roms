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

`tools/timings.test.mjs` holds the latch, the clock and the blink to their figures on both machines, and
`tools/roms-kernal-keyboard.test.mjs` holds a held key's repeats. No test holds the interrupt's length, which changes
with the code of the interrupt: the report gives today's.

## What Is Measured

Every row starts from a machine whose `READY.` has just shown after a reset, with no drive.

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

### The clock

*Mapping the Commodore 64 & 64C* gives the latch as 17,045, `$4295`, on a machine of 1,022,730 Hz, for an interrupt
"approximately" every 1/60 second. A PAL machine's clock is 985,248 Hz, which the book rounds to 985,250: a sixtieth of
either is 16,420.8 cycles, so the nearest latch is 16,421, `$4025`. The test machine's timer takes one cycle more than
its latch from one interrupt to the next, so its clock counts 3,599.7 jiffies a minute on PAL and 3,599.9 on NTSC, which
is 3,600 to the nearest one.

## Adding a Timing

A timing is an entry of `TIMINGS` in `tools/timings.mjs`: its name, its figure for each machine that has one, made with
`counted` or `timed`, and a function that measures it. It gets a row in [the table](#figures) with its source and a line
under [What Is Measured](#what-is-measured). The date above the table is that of every measured value in it, so measure
them all again and change it too.

## Sources

Read on 2026-12-22.

- **Mapping:** Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>.
- **After Life:** *An After Life User's Guide to the C64*, <https://c64os.com/c64os/afterlifeguide/>: a C64 "powers on
  and is ready to accept input in approximately 2 seconds".
