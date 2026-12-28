# 1026. A check an emulator can answer is an agent's work, on VICE

- **Status:** Accepted (amended by 1027 and 1043)
- **Date:** 2026-12-23
- **Deciders:** The maintainers
- **Amends:** 1001

## Context

- Item 4 of [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), which has the
  ROMs built here and tested on the project's own test machine, says that a person tries them in a real emulator. So
  plans marked such a check as a person's, and `/ship-plan` labels an issue `needs-person` from that mark, which
  `/plan-issue` then refuses.
- Agents have done such checks. For [#160](https://github.com/NCodeGroup/c64-roms/issues/160) one read the cassette
  sense line on VICE 3.9, and for [#179](https://github.com/NCodeGroup/c64-roms/issues/179) one saved a program to a TAP
  image there and read it back.
- VICE's `x64sc` starts without a screen under Xvfb, and its monitor types, presses the deck's keys and reads memory
  from a script. Ubuntu's package `vice` holds no ROM, and VICE takes this repository's four.
- vc64web, which [README.md](../../README.md#try-the-roms) names, runs in a browser and picks ROMs in a dialog, which
  suits a person.

## Decision

A check that an emulator can answer is an agent's work, and it is run on VICE. Only a check that needs real hardware is
a person's.

1. **No such check is left to a person.** A plan's Follow-ups never end its line with the mark ` — person`, and its
   issue never gets the label `needs-person`. A session asked to take an issue that has the label, and that an emulator
   can answer, takes the label off, says why on the issue and goes on.
2. **The session that needs the answer runs the check:** the planner for what a design rests on, and the session that
   lands the plan for what its Review checklist asks before the merge.
3. **`tools/vice.mjs` runs it,** as `docs/designs/own-roms/emulator.md` says. When `x64sc` is missing, a session in the
   cloud installs it, and one on a person's own machine names the install command and asks first.
4. **Every ROM the machine runs is this repository's own.** `tools/vice.mjs` names each one for the C64 and its drive.
   A VICE that brings other ROMs may load them as it starts, where nothing runs them, and a session never opens one.
   VICE, which is under the GPL, is run and never read, copied or vendored.
5. **The result is recorded where the check was asked for,** in the issue, the pull request or the design, with VICE's
   version and the steps that ran, and it says that an emulator gave it.
6. **The automated tests need no emulator.** `./build/test.ps1` and CI run none. Whether a CI job of its own should is
   [#10](https://github.com/NCodeGroup/c64-roms/issues/10)'s question, not this record's.

## Options considered

- **Leave the check to a person.** Work waited for someone to repeat steps an agent can run in a minute. Rejected.
- **vc64web in a browser an agent drives.** It needs a browser and its ROM dialog, and gives no monitor to script.
  Rejected.
- **Trust the test machine alone.** It is written from the same descriptions as the ROMs, so a fault in how they were
  read shows on neither. Rejected.
- **Describe the method and keep no tool.** Each run would write the same monitor client again, with the same faults to
  find. Rejected.

## Consequences

- An issue labelled `needs-person` in this repository asks for real hardware, or for a decision or a setting that is a
  person's.
- `tools/vice.mjs` is the project's to keep working as VICE changes. Its tests cover what needs no VICE.
- VICE's model can be wrong as well, so an answer from it is evidence of an emulator, not of a C64.

## References

- VICE, <https://vice-emu.sourceforge.io/>, and its manual's chapters on the monitor and the [file
  formats](https://vice-emu.sourceforge.io/vice_17.html).
- [The design's verification](../designs/own-roms.md#verification) and `docs/designs/own-roms/emulator.md`.
