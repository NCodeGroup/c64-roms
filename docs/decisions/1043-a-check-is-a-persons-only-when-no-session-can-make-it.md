# 1043. A check is a person's only when no session can make it

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Supersedes:** project-template ADR-0099, in part: a check that a session can make is no person's work
- **Amends:** 1026, 1028

## Context

- [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md) makes a check that an emulator can answer
  an agent's work and leaves a person the checks that need real hardware. It doesn't say whether an emulator's answer
  settles the question, so plans ask for the device to confirm it.
  [#252](https://github.com/NCodeGroup/c64-roms/issues/252) is such a request: it asks for a real 1541 to confirm what
  VICE shows, and the maintainer says that VICE answers it.
- An agent works in two kinds of session. One in the cloud has what the repository holds and what it can install, VICE
  included. One on the maintainer's own machine also reaches what only that machine has, such as files of Commodore's
  ROMs.
- `needs-person` is the project template's label for work no agent can do. The template's commands leave an issue that
  has it alone in every session (ADR-0099 in [project-template/](project-template/README.md), by which work only a
  person can do stays off the epic), so an issue that has it waits for a person even where a session on the maintainer's
  machine can do the work.
- Item 5 of [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), by which a
  comparison records what was typed and shown and nothing else of a ROM, lets only a person run `tools/roms-compare.mjs`
  on Commodore's ROMs. For [#189](https://github.com/NCodeGroup/c64-roms/issues/189) an agent ran it at the maintainer's
  request, and [#195](https://github.com/NCodeGroup/c64-roms/issues/195) holds the report.
- The tool prints nothing of a ROM but the text its programs leave on the screen, and item 6 of ADR-1028 lets an agent
  read that report. So an agent that starts the tool learns no more than one that reads a report a person shares, as
  long as it does nothing else with the files.

## Decision

A check goes to the session that can make it. It is a person's only when neither a session in the cloud nor one on the
maintainer's machine can make it.

1. **Any session makes a check that an emulator can answer,** on VICE with this repository's ROMs, as ADR-1026 says.
   VICE's answer settles the question and is recorded as an emulator's. No plan, issue or session asks for the device to
   confirm it, unless the maintainer asks for the physical device. Where VICE and a published description differ, the
   record names both, and the description stays the source of the ROM and its tests. A fault that a real machine shows
   is a bug to file, whatever VICE answered.
2. **Only a session on the maintainer's machine makes a check that needs something only that machine has.** Its issue
   gets the label `needs-local`, never `needs-person`, says what it needs there, and is no sub-issue of an epic, so no
   epic waits for one machine. A session anywhere else, in the cloud, in Copilot's cloud agent or in CI, leaves the
   issue alone, and a run on that machine takes it.
3. **A person does what neither can:** a check of a physical device that no emulator answers or that the maintainer asks
   for, a decision, and a setting or a credential that only a person holds. That alone gets the mark ` — person` in a
   plan and the label `needs-person`. A session that finds the label on other work takes it off, puts `needs-local` on
   where item 2 says so, and says why on the issue.
4. **An issue that asks only for a check, and so changes no file, needs no plan.** The session that is given it makes
   the check, records the result on the issue, files an issue for each fault it finds and closes it.
5. **An agent runs the comparison on another maker's ROMs only when the maintainer asks it to,** in a session on the
   maintainer's machine, for files that the maintainer names in that session, and otherwise never gives the tool one.
   An issue, a comment or a plan is no such request.
   - It hands the paths to `tools/roms-compare.mjs` and reads the report. It doesn't open, copy, measure, hash or
     compare the files by any other means, never looks for a ROM, and writes no path or file name of one into an issue.
   - The tool, its programs and the test machine are those of the default branch, so no unreviewed change reads a
     supplied ROM.
   - The session runs the tool itself: no step of a plan, no test and no CI job does.

Items 1 to 3 replace item 1 of ADR-1026 and its sentence that only a check that needs real hardware is a person's. Item
5 replaces item 5 of ADR-1028 and lets an agent do, on the maintainer's request, what that record's last paragraph lets
a person do. The rest of both stays: what a report holds, whose programs run, that a report is a lead and no source, and
that VICE runs this repository's ROMs alone.

Items 2 to 4 supersede, in part, decision 2 of ADR-0099 in the template's records, by which work only a person can do
stays off the epic: a check that a session can make is no person's work, whatever it needs and whether or not it changes
a file. The rest of that decision stays.

## Options considered

- **Keep the comparison with Commodore's ROMs for a person.** The person would type one command and paste its output,
  and an agent reads that output either way. Rejected.
- **Let an agent take the ROMs where it finds them, or on an issue's word.** Anyone can write an issue, and a search
  opens files nobody named. Rejected.
- **Run Commodore's ROMs in VICE on the maintainer's machine.** Its monitor prints memory, and with it the ROM, which
  the comparison's report never does. Rejected.
- **Keep one label, `needs-person`, and say in the text who can do the work.** The commands read the label and not the
  text, so the work would wait for a person in every session. Rejected.
- **Name the label `needs-emulator`.** A session in the cloud has an emulator, so the label would hold back work it can
  do. Rejected.
- **Name it `needs-roms`.** It fits the comparison alone, every check needs this repository's ROMs, and the next thing
  that only one machine has would need another label. Where the work can be done is what a session has to know, and the
  issue's text says what it needs there. Rejected.

## Consequences

- An issue labelled `needs-person` asks for a device, a decision, a setting or a credential, and nothing a session can
  do.
- The template's commands don't know `needs-local`: `AGENTS.md` tells a session to leave such an issue alone, and the
  session that files one sets the label by hand.
- An answer rests on an emulator where nobody looks at the device. A user's report is then the first sign that VICE is
  wrong.
- That an agent does nothing else with a supplied ROM rests on the agent keeping to item 5: no check in the tool can see
  it.

## References

- [Issue #254](https://github.com/NCodeGroup/c64-roms/issues/254).
- [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md): A check an emulator can answer is an
  agent's work, on VICE.
- [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md): A comparison records what
  was typed and shown, and nothing else of a ROM.
- ADR-0099 in [the template's records](project-template/README.md): Epic workers reach their story's repositories, and
  person-only work stays off the epic.
- [emulator.md](../designs/own-roms/emulator.md) and [comparison.md](../designs/own-roms/comparison.md), which say how
  each check is run.
