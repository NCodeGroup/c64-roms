### Added

- A plan can hold its pull request for a person's check: a `- Hold:` line under its Decisions keeps `/run-issues`, `/run-issues-all-in` and `/run-feedback` from landing the pull request, so the person makes the check, marks it ready and merges it ([ADR-0943](docs/decisions/project-template/0943-a-plan-can-hold-its-pull-request-for-a-persons-check.md)).

### Security

- The `Code review pin` job of `.github/workflows/code-review-pin.yml` loads the NCode Review release that a pull request pins before the pull request can merge, so a release whose action file doesn't load can't merge itself. The merge gate requires the job once the repository's baseline has been set with `tools/Set-RepositoryBaseline.ps1` ([ADR-0944](docs/decisions/project-template/0944-a-pin-update-of-ncode-review-loads-the-release-before-it-merges.md)).
