# 1062. A pulse of SAVE's has its kind's TAP value or the next one

- **Status:** Accepted
- **Date:** 2026-12-30
- **Deciders:** The maintainers
- **Amends:** 1061

## Context

- [ADR-1061](1061-saves-pulses-have-the-tap-values-of-a-c64s-tape.md) gives `SAVE`'s pulses the TAP values of a C64's
  tape, 384, 528 and 688 cycles. Item 2 of its decision has a pulse within one TAP value, 8 cycles, of its length.
- `tape_edge` times each half of a pulse with CIA 1's timer B and looks at it every 7 cycles, so a pulse has no length
  to the cycle ([kernal.md](../designs/own-roms/kernal.md#the-tape)). A timer of a 6526 that `$19` starts runs out in
  cycle latch + 3, as [simulator.md](../designs/own-roms/simulator.md#cias) says with its source. From one start of the
  timer to the next are then the latch's count and 11 to 17 cycles.
- With the latches 181, 252 and 332, a short pulse is 388 to 394 cycles, a medium one 530 to 535 and a long one 688 to
  690, counted on 2026-12-30 on the ROMs of `main` at `90f7c58` with this change, on the test machine, on PAL and NTSC
  alike, for a `SAVE` of a program of 300 bytes and one of a program of one line. A short pulse of 394 cycles is 10
  over 384.
- A TAP image holds a pulse in steps of 8 cycles. VICE 3.7.1's `x64sc` wrote 384 for 68,172 of 69,074 short pulses of
  a program of one line and 392, the next TAP value, for the other 902
  ([kernal.md](../designs/own-roms/kernal.md#on-an-emulator)).

## Decision

A pulse has its kind's TAP value or the next one.

1. **A pulse** is from 384 to 399, from 528 to 543 or from 688 to 703 cycles, and the pulse that a tape has most of
   each kind has its kind's TAP value. This replaces the bound of 8 cycles in item 2 of ADR-1061.
2. **The latches** stand at 181, 252 and 332. The 12 cycles of its item 1 is the figure they are chosen with, and
   `tape_edge` takes 11 to 17 from one start of the timer to the next.
3. **The test** "SAVE writes each kind of pulse at the length of its TAP value" in `tools/roms-kernal-tape.test.mjs`
   fails when the pulse that a tape has most of a kind leaves its TAP value, or when a pulse is shorter than its length
   or more than 15 cycles longer.

## Options considered

- **The TAP value or the next one.** Chosen. It is what the chosen latches write on a 6526 as VICE has it, it changes
  no byte of the ROMs, and every pulse stays within one value of a TAP image of its kind's.
- **Every pulse within 8 cycles.** It takes other latches or other code between two pulses, which changes the ROMs and
  the tape that VICE writes, for pulses that a TAP image holds one value over their kind's. No draft of it is measured.

## Consequences

- Where `tools/roms-kernal-tape.test.mjs` holds a tape to VICE's counts, a change of `SAVE`'s timing saves the tape on
  VICE again.
- Whether a C64's own KERNAL reads this `SAVE`'s tape to its end is not known until the comparison runs again, as
  [#360](https://github.com/NCodeGroup/c64-roms/issues/360) asks.

## References

- [Issue #364](https://github.com/NCodeGroup/c64-roms/issues/364): the test machine times a timer as a 6526 does.
- [ADR-1061](1061-saves-pulses-have-the-tap-values-of-a-c64s-tape.md): the latches and the lengths this record amends.
- `tape_pulse` and `tape_edge` in `roms/kernal/tape.asm`.
