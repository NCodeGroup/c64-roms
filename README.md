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

The sources are in `roms/`, and `./build/build.ps1` builds four files from them:

| ROM | File | Bytes | What it is |
| --- | --- | --- | --- |
| KERNAL | `kernal.rom` | 8192 | The operating system: the screen editor, the keyboard, the interrupt, the serial bus, `LOAD`, and the jump table programs call. Written here from the machine's published interface. |
| BASIC V2 | `basic.rom` | 8192 | The BASIC interpreter, ported from the source of Microsoft BASIC for the 6502 that Microsoft published under the MIT License, and changed into Commodore 64 BASIC V2. |
| Character set | `chargen.rom` | 4096 | Both character sets, upper case with graphics and lower with upper case, each with its reversed half. Every glyph is drawn here. |
| 1541 DOS | `dos1541.rom` | 16384 | The disk drive's ROM: it reads a disk's directory and files over the serial bus, formats a disk with the command `N:name,id` and clears one with `N:name`. Written here; it doesn't write files yet. |

With them an emulator starts to BASIC's `READY.`, runs machine-code and BASIC programs and loads them from a
disk or a tape. They don't match Commodore's ROMs in everything yet:
[docs/designs/own-roms.md](docs/designs/own-roms.md) is the design and says how far each phase has come,
[roms/NOTICE.md](roms/NOTICE.md) holds the notices that go wherever the ROMs go, and
[ADR-1001](docs/decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)
records the decisions.

Commodore 64 is a trademark of its owner. This project is not affiliated with that owner or endorsed by it.

## Use a Release

Each release attaches seven files: `kernal.rom`, `basic.rom`, `chargen.rom`, `dos1541.rom`, `NOTICE.md`,
`LICENSE.txt` and `SHA256SUMS`, built by GitHub Actions from the release's tagged commit. A file's address is
`https://github.com/NCodeGroup/c64-roms/releases/download/<tag>/<file>`, and a published release never changes.

`SHA256SUMS` has one line for each of the other six files: the file's SHA-256 as 64 lower-case hexadecimal
digits, two spaces and the file's name, sorted by name. `sha256sum -c SHA256SUMS`, run in the folder that holds
the files, checks them.

A project that ships the ROMs downloads the files of one tag, refuses a file whose SHA-256 isn't the one it
pinned from that release's `SHA256SUMS`, and ships `NOTICE.md` and `LICENSE.txt` with the ROMs: the MIT License
asks for both notices, this project's and Microsoft's.

## Try the ROMs

The repository holds no emulator. To try the ROMs, build them, open [vc64web](https://vc64web.github.io/), the
web port of VirtualC64, and give it the four files of `artifacts/roms/` in its ROM dialog: it knows each by its
size and first three bytes. [C64 Tank Wars](https://github.com/NCodeGroup/c64-tank-wars), the game the ROMs were
written for, plays on them in vc64web.

On Linux, `node tools/vice.mjs` runs the built ROMs on VICE's `x64sc` from the command line: it types lines, presses the
tape deck's keys and prints the screen, and `node tools/vice.mjs --install` installs VICE on Ubuntu.
`node tools/vice-sample-disk.mjs` plays the tests' sample disk on them there, as CI does before a change lands.
[docs/designs/own-roms/emulator.md](docs/designs/own-roms/emulator.md) says how.

## Development

The quickest way to start is the dev container: open the repository in a GitHub Codespace, or in VS Code with the Dev Containers extension, and [.devcontainer/devcontainer.json](.devcontainer/devcontainer.json) and its [Dockerfile](.devcontainer/Dockerfile) install PowerShell 7, Node.js and 64tass, the assembler the build needs, so the commands below run as they are. [CONTRIBUTING.md](CONTRIBUTING.md#prerequisites) says what to install without the container.

Run from the repository root in PowerShell 7.6 or later:

| Task | Command |
|---|---|
| Build | `./build/build.ps1` |
| Test | `./build/test.ps1` |
| Print the ROMs' timings beside the published ones | `node tools/timings.mjs` |
| Print where the ROMs differ from ROMs you have | `node tools/roms-compare.mjs --kernal <file> --basic <file>` |

The build writes the ROMs to `artifacts/roms/` and a release's files to `artifacts/release/`. The tests run the
built ROMs on a test machine in Node.js, `tools/c64sim/`, so build first.

If you have Commodore's ROMs, `tools/roms-compare.mjs` types the same programs on them and on these, on your own
machine, and prints the rows of the screen that differ. It also saves a program on tape with each set and says which set
loads which tape, at its own speed and off it. It stores nothing of your files, and its report holds only that and what
the programs printed, so you can share it:
[docs/designs/own-roms/comparison.md](docs/designs/own-roms/comparison.md) says how.

### Install 64tass

The build needs [64tass](https://tass64.sourceforge.net/) 1.60.3243, the one outside tool it uses, and takes no other
version. `node tools/tass-install.mjs` says whether that 64tass is there and installs nothing, and
`node tools/tass-install.mjs --install` installs it where it is missing or another version. How it gets there
depends on where the build runs:

| Where | How 64tass gets there |
| --- | --- |
| Dev container or Codespace | Its image has Ubuntu's package of 64tass 1.60.3243, so there is nothing to run. |
| CI, the release build and the Copilot cloud agent | Their workflows run `node tools/tass-install.mjs --install`. |
| Claude Code cloud session | `.claude/hooks/ensure-tass.sh` runs `node tools/tass-install.mjs --install` as the session starts. |
| Linux with `apt-get` | `--install` installs Ubuntu's package of that version where `apt-get` offers it, as on Ubuntu 26.04, with `apt-get` through `sudo` unless it runs as root. |
| Other Linux, macOS, or where that package doesn't install | `--install` downloads 64tass's source release, checks it by its SHA-256 and builds it with `cc`, `make` and `unzip` into `$XDG_CACHE_HOME/c64-roms/`, or `~/.cache/c64-roms/`, with no privilege. |
| Windows 10 or later | `--install` downloads 64tass's own Windows build, `64tass-1.60.3243.zip`, checks it by its SHA-256 and extracts `64tass.exe` with Windows' own `tar` into `%USERPROFILE%\.cache\c64-roms\`, or `%XDG_CACHE_HOME%\c64-roms\` when that is set, with no privilege. |
| Any other system | `--install` fails and names the manual step: take 64tass 1.60.3243 from the project's [files](https://sourceforge.net/projects/tass64/files/) and put it on `PATH`. |

The build looks for 64tass at the path in the `TASS64` environment variable first, then at the copy `--install`
put in the user's cache folder, then on `PATH`. Set `TASS64` to use a 64tass of your own: `--install` changes
nothing while it is set. `node tools/tass-install.mjs --install --from-source` builds the source release on Linux
or macOS even where Ubuntu's package is offered.

## AI-Assisted Workflow

This repository is set up for plan-then-execute coding: Claude Opus plans each change into `PLAN.md`, a cheaper model
executes it one verified step at a time, and any step that needs a decision goes back to Opus. Each story carries a
planning tier, `plan:fable`, `plan:opus` or `plan:pattern`, and the stories whose design is timing-critical, or that
later stories build on, are planned on a stronger model, Fable, as "Model routing and Fable budget" in
[AGENTS.md](AGENTS.md#model-routing-and-fable-budget) says. [AGENTS.md](AGENTS.md) is the index of the instructions
every agent follows.

Work in Claude Code or GitHub Copilot, and switch whenever you like: both have the same commands, and `PLAN.md` is the
only state they share, so one can plan and the other execute. Each bills its own subscription.

| Tool | Plan | Execute | Re-plan one step | Review | Land, then finish |
|---|---|---|---|---|---|
| Claude Code | `/plan-feature <what to build>` (or `/plan-bugfix`, `/plan-refactor`, `/plan-tests`, …), or `/plan-issue #42` for an issue, then review `PLAN.md` | `/orchestrate-plan` | `/replan-step N` | `/review-plan-diff` | `/ship-plan`, then `/finish-plan` |
| Copilot Chat in VS Code | The Copilot Planner agent on Opus, or `/plan-feature` or `/plan-issue #42` | Run all steps with subagents, or Execute next step | Re-plan with the planner | Review the work | `/ship-plan`, then `/finish-plan` |
| Copilot CLI | `copilot --model claude-opus-5.5`, then `/plan-feature` or `/plan-issue #42` | `/model claude-sonnet-5.5`, then `/orchestrate-plan` | `/replan-step N` | `/review-plan-diff` | `/ship-plan`, then `/finish-plan` |

In Claude Code, plan in Accept edits mode and execute in Auto. A `plan:fable` story is planned on Fable with
`/plan-fable #<number>`, from a Claude Code session on any model, and `/orchestrate-plan` executes it as it does any
plan; `/replan-fable N` re-plans a step on Fable once Opus re-planned it twice without success
([ADR-1002](docs/decisions/1002-opus-plans-and-fable-plans-the-timing-critical-stories-through-plan-fable-and-replan-fable.md)).
Only Claude Code has Fable, so a Copilot session does everything but those two commands.

Each plan gets its own git worktree under `.claude/worktrees/`, in every tool, so several sessions can work on different plans at once.

The workflow files come from a Copier template, which owns them: never edit `.template/`, `.template-version`, `.githooks/pre-push`, `.github/instructions/project-template.instructions.md`, `.copier-answers.yml`, `CLAUDE.md`, `.claude/rules/agents.md` or the commands, agents and skills the template generates. To change how agents work here, edit `AGENTS.md` or a file it lists. To pull in template improvements, run `.\.template\Update-Project.ps1`: it updates itself, replaces the template's files, merges template changes into the shared settings files, and never touches `AGENTS.md` or this README. To plan the update first, with a trial run, the project files that need changing and the checks, run `/plan-template-update`. The weekly `template-update` workflow opens an issue, labeled `template-update`, when a newer template version is out, and closes it once the project has updated; `/plan-issue` plans it.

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
