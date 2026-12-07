# Roadmap

What C64 ROMs intends to do over the next year. Open issues hold the detail and the current state; this page
is the direction. It is reviewed at least once a year and when a release changes it.

[//]: # "Maintainers: replace the prompts with the project's own plans, and review this page at least once a year."

## Scope

C64 ROMs covers what [README.md](README.md) describes. A feature outside that starts as an issue, where the
maintainers say whether it fits.

## Next Twelve Months

[//]: # "Maintainers: list what the project plans to do in the next twelve months, one bullet each, linking its epic rather than listing its stories."

- **The ROM set.** Take the four ROMs through the phases of
  [docs/designs/own-roms.md](docs/designs/own-roms.md#rollout-and-phases): BASIC V2 statement by statement,
  published addresses, the devices, timings, and a tool that compares them with ROMs a person owns.
- **Supply chain.** Keep external inputs pinned and current
  ([ADR-0008](docs/decisions/project-template/0008-external-inputs-are-pinned-and-kept-current.md)),
  and raise the OpenSSF Scorecard score where the repository controls it
  ([ADR-0020](docs/decisions/project-template/0020-github-projects-are-scored-by-openssf-scorecard.md)).
- **OpenSSF Best Practices.** Reach the silver level, which needs a second owner for continuity
  ([GOVERNANCE.md](GOVERNANCE.md#continuity), [docs/best-practices-badge.md](docs/best-practices-badge.md)).

## Not Planned

[//]: # "Maintainers: list what the project rules out, and why."

- **Commodore's ROMs.** The project never holds, serves or links a download of a Commodore ROM image, and never
  reads one to write its own: the set exists so that nobody needs one.
- **GPL or LGPL code.** None is copied in, because the whole set stays under the MIT License.
