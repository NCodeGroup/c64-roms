---
description: When a change takes a changelog entry while the project is pre-release
applyTo: "**"
---

# Changelog Rules

- While the Landing section of `AGENTS.md` says `pre-release: untracked` and no version tag of 1.0.0 or later exists, the changelog says what the product does and lists no changes ([ADR-0015](../../docs/decisions/project-template/0015-a-pre-release-project-describes-the-product-as-it-is.md): a pre-release project describes the product as it is). So a fix to behaviour that no stable release has shipped adds no `changelog.d/` entry, also when a user can see the fix, and changes an entry only when that entry no longer matches the code. A review asks for no entry for such a fix, and names an entry only when the change makes it wrong.
