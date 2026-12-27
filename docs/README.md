# Documentation

The documents that describe C64 ROMs: what it decided, how larger work is designed, and
the contracts it offers. Every document in `docs/` has a line here.

## What Lives Where

- [architecture.md](architecture.md) and [assurance-case.md](assurance-case.md): the components and the rules the design
  keeps, and why the design meets its security requirements.
- [best-practices-badge.md](best-practices-badge.md): where the repository meets each OpenSSF Best Practices criterion,
  for registering at bestpractices.dev.
- [best-practices-criteria.md](best-practices-criteria.md): every OpenSSF Best Practices criterion of the three levels,
  with the answer to expect, its evidence and the prompt that registers the project; the template owns it.
- [decisions/](decisions/README.md): architecture decision records, one short file per decision, with the project
  template's own decisions in [decisions/project-template/](decisions/project-template/README.md).
- [designs/](designs/_template.md): design documents for work bigger than one plan, started from
  [designs/_template.md](designs/_template.md). Each keeps its status current, and its decisions become records in
  `decisions/` as its phases land.
- [designs/own-roms.md](designs/own-roms.md): the ROMs' design, with an annex for each part:
  [basic.md](designs/own-roms/basic.md), [kernal.md](designs/own-roms/kernal.md),
  [iec.md](designs/own-roms/iec.md), the serial bus, [dos1541.md](designs/own-roms/dos1541.md),
  [chargen.md](designs/own-roms/chargen.md), [simulator.md](designs/own-roms/simulator.md), the test machine,
  [emulator.md](designs/own-roms/emulator.md), checks on VICE, [timings.md](designs/own-roms/timings.md), the timing
  figures, [comparison.md](designs/own-roms/comparison.md), how a person compares the ROMs with their own, and
  [addresses.md](designs/own-roms/addresses.md), the published addresses and where each goes.
- [replies.md](replies.md): the standard replies to people outside the project, for declining an issue, closing a pull
  request and answering a claim, which the maintainers post word for word.

## Rules

- A document changes in the same pull request as the code it describes. A pull request that changes a documented
  behavior, contract or procedure and leaves its document unchanged is incomplete.
- A document claims only what is built. Planned work is named with the issue that tracks it, never described as if it
  existed.
- A document links to a decision record rather than restating its reasoning, so the reasoning has one home.
- A new document gets a line in this index, in the same change.
