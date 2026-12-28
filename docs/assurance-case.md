# Assurance Case

This page states C64 ROMs's security requirements, the threats it considers, and why
the design and the way it is built meet them. [architecture.md](architecture.md) describes the components;
[README.md](../README.md) is the user-facing summary.

## Security Requirements

- **R1.** Every file the ROMs are built from is written for this project, or comes from a source whose licence
  allows it under the MIT License and is kept with that licence and its origin. No line comes from a Commodore ROM
  image, listing or disassembly, and no GPL or LGPL code is copied ([provenance](designs/own-roms.md#provenance)).
- **R2.** A release's ROMs are built and tested from its tagged commit, and the release attaches them with
  `NOTICE.md`, `LICENSE.txt` and `SHA256SUMS`, which holds the SHA-256 of each and which `sha256sum -c SHA256SUMS`
  checks. A published release can't change
  ([ADR-1001](decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)).
- **R3.** `vendor/ms-basic/` holds Microsoft's published BASIC source byte for byte, at the commit its `README.md`
  pins.
- **R4.** Code that runs while a release is built or tested can't write the release.

Users must not rely on the ROMs as a security boundary: like Commodore's, they run whatever program or disk image
their user loads, with the whole machine at its disposal. They aren't Commodore's ROMs byte for byte, and they
differ from them where the [phases](designs/own-roms.md#rollout-and-phases) haven't reached yet. A file that doesn't
come from a release, or whose SHA-256 isn't the one that release's `SHA256SUMS` gives, isn't the project's.

## Threat Model

The trust boundary is the repository's default branch and the GitHub Actions runs that build from it: a change reaches
the default branch only through a reviewed pull request, and a release is made only by
`.github/workflows/release-roms.yml`, at a tag whose commit is on that branch. Inside it, the project trusts the people
and agents who write the ROMs, Microsoft's repository at the pinned commit, the build tools, Node.js at the release
`.node-version` names and 64tass at the version `tools/roms-build.mjs` pins, from Ubuntu's archive, from its source
release or, on a Windows machine, from its Windows build, the last two of which `tools/tass-install.mjs` checks by their
SHA-256, the actions, each pinned to a commit, and GitHub. CI's `build-and-test` job also runs VICE, an emulator, from
Ubuntu's archive and at the version it offers, to play the sample disk on the ROMs: that job's token only reads, and no
file of a release comes from it. Outside it are the emulators and machines the ROMs run on, and the programs and disks
they load. The threats are those [the ROMs' design](designs/own-roms.md#security-analysis) lists.

| Threat | In scope | Countered by |
| --- | --- | --- |
| Code from a Commodore ROM, or from a GPL or LGPL project, enters the ROMs | Yes | R1: the provenance rules; each source file's first comment, which names its origin; a `; C64:` comment on every change to Microsoft's code; the review checklist of each plan |
| The vendored Microsoft source differs from the published one | Yes | R3: `tools/vendor-ms-basic.test.mjs` pins each file's SHA-256, and `./build/test.ps1` runs it |
| A released ROM differs from its sources | Yes | R2: `release-roms.yml` builds the ROMs from the tagged commit, tests them and attaches them with `SHA256SUMS` before the release is published, and a published release is immutable |
| Code that runs in a release's build or tests changes a release | Yes | R4: `release-roms.yml` builds and tests in a job whose token only reads; the job that may write a release runs no build, only `tools/release-publish.mjs`, which refuses a folder that isn't the seven files or whose `SHA256SUMS` doesn't match them; `tools/release-workflow.test.mjs` holds the workflow to that |
| A Commodore ROM ends up in the repository or a release | Yes | R1 and R2: `artifacts/` is ignored, so no built file is committed; a release attaches only the files the build wrote; the review checklist of each plan |
| A report of the comparison shares part of a Commodore ROM | Yes | `tools/roms-compare.mjs` writes no file and prints typed lines, rows of the screen and which set loaded which tape at which multiple of its pulses, never a byte or an address of a supplied ROM or a pulse of a tape it wrote; its programs are the repository's own, and `tools/roms-compare-programs.test.mjs` fails on one whose text, as typed, holds `PEEK`, `POKE`, `SYS`, `USR` or `WAIT` or sends a drive a command but `I0`; the review of each program sees what the editing keys compose ([ADR-1028](decisions/1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), [ADR-1052](decisions/1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md), [ADR-1057](decisions/1057-the-comparison-also-plays-each-tape-off-its-speed.md)); an agent that a maintainer has run the tool reads nothing of the files but the report ([ADR-1043](decisions/1043-a-check-is-a-persons-only-when-no-session-can-make-it.md)) |
| A program or disk image misuses the ROMs | No | The ROMs run inside an emulator or on a C64 and handle only what their user loads: they are no security boundary |

## Secure Design Principles Applied

- **Economy of mechanism.** 64tass is the only outside build tool, and every other tool is a Node.js ES module that
  uses only Node's built-in modules, so the build has no package dependencies.
- **Fail-safe defaults.** The build writes no ROM whose size or first bytes are wrong, and fails when a memory
  region outgrows its addresses. `release-roms.yml` publishes nothing when the run's commit has no version tag, and
  `tools/release-publish.mjs` stops on any failure of `gh` but GitHub's answer that something isn't there.
- **Complete mediation.** Every change reaches the default branch through a pull request with passing CI, and every
  release goes through the build and the tests at its tag; a tag named by hand is published only when its commit is
  on the default branch.
- **Least privilege.** Each workflow's token holds at most read access unless a job asks for more. In
  `release-roms.yml`, only the job that runs no build may write, no step of the build job is given a token, and no
  checkout keeps one.
- **Open design.** The sources, the build, the tests, the design and its provenance rules are public, and anyone
  checks a release's files with `sha256sum -c SHA256SUMS`: nothing rests on a secret.

## Common Weaknesses Countered

- **CWE-494** (Download of Code Without Integrity Check): R2. Each release's `SHA256SUMS` gives the SHA-256 by which
  a project that ships the ROMs pins each file.
- **CWE-829** (Inclusion of Functionality from Untrusted Control Sphere): R1 and R3. Only sources the provenance
  rules allow enter the ROMs, and the vendored source is pinned by SHA-256.
- **CWE-250** (Execution with Unnecessary Privileges): R4. The release is built with a token that only reads, and
  only the job that runs no build may write it.

## Evidence

- **Gate:** CI runs the project's commands on every pull request.
- **Tests:** `./build/test.ps1` runs `tools/*.test.mjs`: the build tools, the test machine, the vendored files' pins in
  `tools/vendor-ms-basic.test.mjs`, the release workflow's rules in `tools/release-workflow.test.mjs`,
  `tools/release-publish.mjs` with a stand-in for `gh`, and the built ROMs on the test machine, as a PAL and an NTSC
  machine. CI runs them on every pull request, and `release-roms.yml` at each version tag before it publishes. After the
  tests, CI plays the sample disk on the built ROMs in VICE, an emulator the project didn't write
  ([ADR-1027](decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md), by which a change that breaks
  that can't land).
- **Releases:** each release attaches `SHA256SUMS`, which `sha256sum -c SHA256SUMS` checks, and can't change once
  published
  ([ADR-1001](decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)).
- **Static analysis:** with `.github/workflows/codeql.yml`, which runs CodeQL on every pull request, a fork's too, or
  else CodeQL's default setup configured and analyzing at least one language, the repository ruleset blocks a pull
  request that adds a CodeQL alert at warning level or above, or a security alert of any severity
  ([ADR-0005](decisions/project-template/0005-the-default-branch-accepts-changes-only-through-pull-requests.md),
  [ADR-0030](decisions/project-template/0030-the-code-scanning-rule-is-added-only-where-codeql-analyzes-a-language.md),
  [ADR-0044](decisions/project-template/0044-a-fork-pull-request-merges-without-a-bypass.md)). CodeQL's
  `js/http-to-file-access` rule flags each write of data from the network to a file; a person dismisses its alert on
  each write named here, and no change to the code is made to quiet it: `buildFromSource` and `installBinary` in
  `tools/tass-install.mjs` write a zip only once its SHA-256 equals the one `TASS` in `tools/roms-build.mjs` pins, to
  a name the code gives it in a folder `mkdtempSync` makes, so nothing the download holds picks the path or the bytes,
  and their alerts are false positives; `node tools/vendor-65x02.mjs`, run by hand, writes `vendor/65x02/6502.jsonl`
  and `vendor/65x02/LICENSE` from files at the commit `COMMIT` pins, to paths the code gives, and
  `tools/vendor-65x02.test.mjs` pins each file's SHA-256, so writing what it downloads is its purpose, and its alerts
  are won't fix.
- **Review:** every change reaches the default branch through a pull request with passing CI and every conversation
  resolved, and the ruleset refuses force pushes and deletion
  ([ADR-0005](decisions/project-template/0005-the-default-branch-accepts-changes-only-through-pull-requests.md),
  [ADR-0014](decisions/project-template/0014-every-pull-request-discussion-is-remediated-and-replied-to-before-it-merges.md)).
  NCode Review reviews each pull request and approves a clean one.
- **Dependencies:** pinned, and moved by reviewed updates
  ([ADR-0008](decisions/project-template/0008-external-inputs-are-pinned-and-kept-current.md)) that wait three days for
  a new version ([ADR-0009](decisions/project-template/0009-new-dependency-versions-wait-a-cooldown.md)). Dependabot
  proposes the updates, except for 64tass, which Dependabot doesn't track: `TASS` in `tools/roms-build.mjs` pins its
  version, Ubuntu's package of it, its source release's SHA-256 and its Windows build's SHA-256, the build refuses any
  other version, `tools/tass-install.mjs` installs that version, and `tools/dev-setup.test.mjs` keeps the dev
  container's package the same. A new version moves there by hand, in a reviewed pull request. VICE, which checks the
  ROMs in CI and makes no file of a release, isn't pinned: it comes at the version the runner's Ubuntu offers
  ([ADR-1027](decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md)).
- **Response:** [SECURITY.md](../SECURITY.md) defines private reporting, coordinated disclosure and credit.

## Security Reviews

[//]: # "Maintainers: record each security review, newest first: its date, who did it, what it covered (the security
requirements and the trust boundary above) and what it found. The OpenSSF Best Practices gold level asks for one in
the last five years."

None recorded yet.
