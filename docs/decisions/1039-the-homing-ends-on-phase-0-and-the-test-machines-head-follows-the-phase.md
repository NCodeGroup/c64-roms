# 1039. The homing ends on phase 0, and the test machine's head follows the phase

- **Status:** Accepted (amended by 1041)
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1019

## Context

- A four-phase stepper moves the 1541's head, and its phase is bits 0 and 1 of `$1C00`: the cycle 00, 01, 10, 11 moves
  the head inwards, half a track for each step (*Inside Commodore DOS*, page 194; *Commodore 1541 Troubleshooting &
  Repair Guide*, page 24).
- *Inside Commodore DOS* prints the phase read from `$1C00` with the head on each track of a 1541: 0 on every odd
  track and 2 on every even one, so 0 on track 1 and 2 on track 18. "The phase of the stepper motor is always even (0
  or 2) when the head is on a track" (page 195). The half tracks between have 1 and 3, so a half track's phase is its
  number modulo 4, counted from 0 on track 1.
- A stepper's rotor rests where the energised winding holds it, and its torque repeats every four steps (Wikipedia,
  "Stepper motor"). So the phase says where the head rests, to a multiple of four half tracks, and the count of the
  steps doesn't. "The position of track 1 is determined by a mechanical stop that limits the outward movement of the
  read/write head" (*Inside Commodore DOS*, chapter 3): the repair guide's track No. 1 stop (page 18).
- `read_position` steps outwards 90 half tracks when the head's track is unknown and takes the head to be on track 1,
  whatever phase the steps end on. A reset leaves phase 0, so that homing ends on phase 2. A read that ATN leaves
  between a track's two half steps, or during a homing, leaves any of the four phases.
- VICE 3.7.1 holds the head to the same phases. On 2026-12-27, with the homing's count set to 88, 89, 90, 91 and 92
  after a reset, its monitor's `io 1c00` named the head's track as 1.0, 1.0, 1.0, 1.5 and 1.0 behind the homing and as
  18.0, 17.5, 17.0, 18.5 and 18.0 behind the 34 half steps inwards that follow. Only the homings that end on phase 0,
  88 and 92, bring the head to track 18. Behind 90 the head is a track short, and the read finds its sector only
  because VICE reads a header of track 17 at track 18's bit rate, which names the track. Behind 89 and 91 the head
  stands between two tracks, and the read ends in error 74, as it does when ATN leaves a read between two half steps:
  [issue #221](https://github.com/NCodeGroup/c64-roms/issues/221) has the program that shows it.
- The test machine's head moves by the change of the phase alone and stops at the ends, so every homing there ends on
  track 1 and no test shows the fault.

## Decision

The homing ends on phase 0, the phase of track 1, and the test machine's head rests where the phase is its half
track's own.

1. **The homing.** When the head's track is unknown, `read_position` steps outwards 90 half tracks, which bring the
   head against the stop from any track, and then on, a half step at a time, until bits 0 and 1 of `$1C00` are 0. The
   head is then on track 1 whatever phase the homing began with: 92 half steps after a reset. A track has phase 0 when
   its number is odd and 2 when it is even, as the published table has them, so the head stops where a disk's tracks
   lie.
2. **A format's homing is the same.** This changes point 6 of ADR-1019, by which the head steps out 90 half tracks
   before a format: it steps out as point 1 says. The rest of ADR-1019 stays.
3. **The test machine's head.** A half track's phase is `halfTrack & 3`. A write of the phase one more than the head's
   half track has, modulo 4, moves the head up one, and one less moves it down one. The phase its half track has, or
   the opposite one, moves nothing, and neither does a step into the stop at half track 0 or 83: the head then keeps a
   half track whose phase isn't the one written. `reset()` leaves the head where it is.
4. **What the model adds.** No published document says which way a head goes for the opposite phase, where a
   stepper's torque is nothing, or what it does against the stop. The model moves nothing there, and its head ends the
   five homings above where VICE's does.

## Options considered

- **One half step more when the phase is odd, then the 90.** The head ends on a whole track, but on track 1 only from
  two of the four phases, and a track short from the other two. Rejected.
- **A header read behind the homing, to take the track from the disk.** It needs no phase. A blank disk, which a
  format homes on, has no header, and a head between two tracks reads none. Rejected.
- **A track's two half steps with interrupts off,** so no read is left between them. ATN would wait 8 ms where the
  drive serves it within 500 cycles, and the homing after a reset would still end on phase 2. Rejected.
- **The test machine as it is, and the check left to VICE.** A check an emulator can answer is an agent's work
  ([ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md)), so the fault then shows only in a
  check an agent runs by hand, at moments no test repeats. Rejected.

## Consequences

- A read that ATN leaves anywhere in a seek or a homing is made again from track 1. `tools/roms-dos-sector.test.mjs`
  leaves one with each of the four phases.
- The first read after a reset takes two half steps more, 8 ms.
- On the test machine a ROM whose homing ends on another phase reads nothing, where VICE lets the 90 half steps pass.
- The phase of track 1 rests on one published table and on VICE. A check on a real 1541 is a person's.

## References

Each was read on 2026-12-27.

- Richard Immers and Gerald G. Neufeld, *Inside Commodore DOS* (Datamost, 1984),
  <https://www.pagetable.com/docs/Inside%20Commodore%20DOS.pdf>: the stop of track 1, chapter 3; the stepper's bits,
  page 194; the phase of each track, page 195. Only its prose is read, never its analysis of Commodore's ROM.
- Michael G. Peltier, *Commodore 1541 Troubleshooting & Repair Guide* (Howard W. Sams, 1985),
  <https://archive.org/stream/Commodore_1541_Troubleshooting_and_Repair_Guide/Commodore_1541_Troubleshooting_and_Repair_Guide_djvu.txt>:
  the track No. 1 stop, page 18; the track select circuit, page 24.
- Wikipedia, "Stepper motor", <https://en.wikipedia.org/wiki/Stepper_motor>.
- [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md): A format writes each track in one pass
  with gaps of 9 bytes and reads it back.
- [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md): A check an emulator can answer is an
  agent's work on VICE.
- [docs/designs/own-roms/dos1541.md](../designs/own-roms/dos1541.md#reading-a-sector) and
  [docs/designs/own-roms/simulator.md](../designs/own-roms/simulator.md#drive).
