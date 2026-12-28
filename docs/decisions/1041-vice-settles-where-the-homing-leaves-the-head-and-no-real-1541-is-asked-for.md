# 1041. VICE settles where the homing leaves the head, and no real 1541 is asked for

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1039

## Context

- [ADR-1039](1039-the-homing-ends-on-phase-0-and-the-test-machines-head-follows-the-phase.md), by which the homing ends
  on phase 0, rests the phase of track 1 on one published table and on VICE. Its last consequence leaves a check on a
  real 1541 to a person, and [#252](https://github.com/NCodeGroup/c64-roms/issues/252) asks for that check: the first
  `LOAD"$",8` after power-on lists the directory, and the head stands on track 18.
- VICE models the stepper, its phases and the disk's tracks, so it can answer the question.
  [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md) makes a check an emulator can answer an
  agent's work.
- VICE 3.9 answers it with yes, on PAL and NTSC, on 2026-12-28: the homing takes 92 half steps, 34 bring the head to
  track 18, and none follows. [The drive's annex](../designs/own-roms/dos1541.md#the-homing-on-an-emulator) has the
  steps and the result.
- The listing alone answers nothing, and neither does the place where the head ends. A homing that ends a track short
  lists the directory too, because the ROM reads a header of the track the head is on and steps to the right one. The
  log of the half steps shows that fault.

## Decision

VICE's answer settles where the homing leaves the head. No check on a real 1541 is asked for, of a person or of an
agent.

1. **The record of it** is the drive's annex, which names VICE's version and the steps, and says that an emulator gave
   the answer.
2. **This replaces the last consequence of ADR-1039** where it leaves a check on a real 1541 to a person. The rest of
   ADR-1039 stays.
3. **A report from a real drive reopens the question.** A disk that doesn't read on one after a homing is a bug to file,
   with what the drive showed.

## Options considered

- **Keep the check for a person with a 1541.** It would confirm the published table on the drive itself, and it waits on
  hardware for a question that the table and an emulator answer alike. Rejected.
- **A check of the half steps in CI's run on VICE.** The test machine reads nothing after a homing that ends on another
  phase, so `./build/test.ps1` fails on the same fault. Rejected.

## Consequences

- #252 needs no person, and no issue waits for a real 1541 on the homing's account.
- The phase of track 1 rests on one published table and on an emulator. If a real 1541 differs from both, a user's
  report is the first sign of it.

## References

- *Inside Commodore DOS* and the other sources of the stepper's phases, in the References of
  [ADR-1039](1039-the-homing-ends-on-phase-0-and-the-test-machines-head-follows-the-phase.md): The homing ends on phase
  0, and the test machine's head follows the phase.
- [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md): A check an emulator can answer is an
  agent's work, on VICE.
- [docs/designs/own-roms/dos1541.md](../designs/own-roms/dos1541.md#the-homing-on-an-emulator), the check's steps and
  its result.
