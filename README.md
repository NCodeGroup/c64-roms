# C64 ROMs

Royalty-free, MIT-licensed ROMs for the Commodore 64: KERNAL, BASIC V2, character set and 1541 DOS.

[//]: # "Badges: to show the CI status, add this line below, with the repository's owner and name:"
[//]: # "[![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/ci.yml)"
[//]: # "Badges: to show the OpenSSF Scorecard, add this line below, with the repository's owner and name:"
[//]: # "[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/OWNER/REPO/badge)](https://scorecard.dev/viewer/?uri=github.com/OWNER/REPO)"
[//]: # "Badges: once the project is registered at bestpractices.dev, record its number as docs/best-practices-criteria.md says, then add the OpenSSF Best Practices badge that page shows."

This repository is public for transparency and doesn't take outside contributions, as [CONTRIBUTING.md](CONTRIBUTING.md) says.

## The ROMs

C64 ROMs is the home of a set of four ROMs that start a Commodore 64 and its disk drive: a KERNAL, a BASIC V2, a
character set and a DOS for the 1541. Anyone may use, change and ship them, in an emulator, on hardware or in a
product, with no fee and no permission to ask for, under the [MIT License](LICENSE.txt).

Three rules keep it that way:

- **No Commodore ROM.** The repository holds no Commodore ROM image, listing or disassembly, and none is opened,
  copied or paraphrased to write these ROMs.
- **No GPL or LGPL code.** No code under the GPL or the LGPL is copied in, so the whole set stays under the MIT
  License.
- **Every source is named.** A file that comes from another project is one whose licence allows it, and it is kept
  with that licence and the place it came from.

The repository holds its rules, its checks and its agent setup. It holds no ROM source, so `./build/build.ps1`
builds nothing and `./build/test.ps1` tests nothing, and each says so.

Commodore 64 is a trademark of its owner. This project is not affiliated with that owner or endorsed by it.

## Development

The quickest way to start is the dev container: open the repository in a GitHub Codespace, or in VS Code with the Dev Containers extension, and [.devcontainer/devcontainer.json](.devcontainer/devcontainer.json) installs PowerShell 7 and Node.js, so the commands below run as they are. [CONTRIBUTING.md](CONTRIBUTING.md) says what to install without it.

Run from the repository root in PowerShell 7.6 or later:

| Task | Command |
|---|---|
| Build | `./build/build.ps1` |
| Test | `./build/test.ps1` |

## AI-Assisted Workflow

This repository is set up for plan-then-execute coding: a planner writes each change into `PLAN.md`, a cheaper
model executes it one verified step at a time, and any step that needs a decision goes back to the planner. Fable
plans and re-plans, through the `fable-planner` agent, and Sonnet runs every other stage. Each story carries a
planning tier, `plan:fable`, `plan:opus` or `plan:pattern`, which says how it is planned, as "Model routing and
Fable budget" in [AGENTS.md](AGENTS.md#model-routing-and-fable-budget) says. [AGENTS.md](AGENTS.md) is the index
of the instructions every agent follows.

Work in Claude Code, from a session on Sonnet:

| Stage | What to run |
|---|---|
| Plan a `plan:fable` story and run it | Ask the session: "Follow docs/runbooks/fable-story.md for #42." |
| Take a story of another tier from plan to landing | `/run-issues #42` |
| Execute a plan | `/orchestrate-plan` |
| Re-plan a step that two re-plans didn't fix | Ask the session: "Follow docs/runbooks/fable-replan.md for step N in the plan's worktree." |
| Review | `/review-plan-diff` |
| Land, then finish | `/ship-plan`, then `/finish-plan` |

Nobody types a planning command, such as `/plan-issue`, `/plan-feature` or `/replan-step`: its front matter names
another model. Ask a Sonnet session to run it through the `fable-planner` agent, or to follow
[docs/runbooks/fable-story.md](docs/runbooks/fable-story.md) or
[docs/runbooks/fable-replan.md](docs/runbooks/fable-replan.md). GitHub Copilot has the same commands for every
stage but planning: it has no Fable, so a Copilot session executes, reviews and lands a plan and stops before a
planning stage.

Each plan gets its own git worktree under `.claude/worktrees/`, in every tool, so several sessions can work on different plans at once.

The workflow files come from a Copier template, which owns them: never edit `.template/`, `.template-version`, `.githooks/pre-push`, `.github/instructions/project-template.instructions.md`, `.copier-answers.yml`, `CLAUDE.md` or the commands, agents and skills the template generates. To change how agents work here, edit `AGENTS.md` or a file it lists. To pull in template improvements, run `.\.template\Update-Project.ps1`: it updates itself, replaces the template's files, merges template changes into the shared settings files, and never touches `AGENTS.md` or this README. To plan the update first, with a trial run, the project files that need changing and the checks, run `/plan-template-update`. The weekly `template-update` workflow opens an issue, labeled `template-update`, when a newer template version is out, and closes it once the project has updated; `/plan-issue` plans it.

## Project

- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, build, test and propose a change.
- [SECURITY.md](SECURITY.md): how to report a vulnerability privately.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [GOVERNANCE.md](GOVERNANCE.md) and [ROADMAP.md](ROADMAP.md): how we work together, who decides, and where the project is going.
- [docs/architecture.md](docs/architecture.md) and [docs/assurance-case.md](docs/assurance-case.md): how the project is built, and why it meets its security requirements.
- [docs/decisions/](docs/decisions/README.md): the decisions behind the design, the project's and the template's.
- [docs/replies.md](docs/replies.md): the replies the maintainers post to people outside the project.
- `CHANGELOG.md`: in the Keep a Changelog format, what the product does until its first stable release, while `AGENTS.md`'s Landing section says `pre-release: untracked`, and what changed in each release from then on. The first plan creates it.
- [LICENSE.txt](LICENSE.txt): the license.

## License

C64 ROMs is licensed under the [MIT License](LICENSE.txt).
