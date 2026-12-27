# 1037. A split sets a narrowed story's tier by the criteria, once the maintainer approves it

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1000, 1002

## Context

- Item 4 of [ADR-1000](1000-fable-plans-every-story-by-its-planning-tier-through-the-fable-planner-agent.md) says that a
  story's planning tier is raised, never lowered.
  [ADR-1002](1002-opus-plans-and-fable-plans-the-timing-critical-stories-through-plan-fable-and-replan-fable.md) keeps
  that item without its clause on decision records.
- The rule keeps a session from planning a hard story on a weaker model by relabelling it. It takes for granted that the
  story's scope stays the same.
- `/decompose-issue` breaks that premise. When it splits an issue that has a parent epic, the issue itself becomes the
  split's first story, with its title and body narrowed to that story's part, and the rest moves to other issues.
- The split of [#83](https://github.com/NCodeGroup/c64-roms/issues/83), a `plan:fable` story, is such a case. It keeps
  the limit on a command's length and the checks of the form of `N`, and the timing-critical work moves to
  [#214](https://github.com/NCodeGroup/c64-roms/issues/214),
  [#215](https://github.com/NCodeGroup/c64-roms/issues/215) and
  [#216](https://github.com/NCodeGroup/c64-roms/issues/216). What #83 keeps meets no `plan:fable` criterion, and item 4
  still holds it on that tier, so the session has to ask. The maintainer's answer there is `plan:opus`.

## Decision

A split that narrows an issue it reuses sets the narrowed story's tier by the tier criteria, which may give a lower tier
than the issue had, once the maintainer approves it in the split.

1. **The criteria are those of any story:** item 2 of ADR-1002 for `plan:fable`, and item 1 of ADR-1000 for `plan:opus`
   and `plan:pattern`. They are read against the narrowed text alone, as for a story that has no tier yet.
2. **The maintainer approves the tier with the split.** The question that shows the split names the issue's old tier and
   the narrowed story's tier. The label changes when the split is filed, never before the approval.
3. **Nothing else lowers a tier.** While a story keeps its scope, item 4 of ADR-1000 holds: its tier is only raised.

## Options considered

- **Keep the old tier on the narrowed story.** Rejected: a story that needs no timing-critical design would spend a run
  of the weekly Fable allowance, and `/run-issues`, `/run-issues-all-in` and `/run-epic` couldn't take it.
- **Lower the tier without asking.** Rejected: the session that splits the issue also judges what is left of it, and a
  `plan:fable` design planned on a weaker model is the costly mistake the tiers prevent. The split asks the maintainer
  before it files anything, so the approval costs no question of its own.
- **Close the issue and file the narrowed story as another one.** Rejected: the issue's links, comments and place in its
  epic would be lost to get around a label.
- **Let any session lower a tier the criteria don't support.** Rejected: a story whose scope hasn't changed was given
  its tier with the whole epic in view, and item 4 of ADR-1000 keeps a later session from arguing it down.
- **Set the tier by the criteria, with the maintainer's approval in the split (chosen).**

## Consequences

- The bullet on raising a tier in "Model routing and Fable budget" of
  [AGENTS.md](../../AGENTS.md#model-routing-and-fable-budget) states the exception, so a session that splits an issue
  finds it where it finds the rule.
- `/decompose-issue` is the template's and knows no tiers: the session that runs it here adds them to the split it
  shows.
- The wrong choice shows as a story relabelled `plan:fable` again when its plan turns out to need a timing-critical
  design.

## References

- [ADR-1000](1000-fable-plans-every-story-by-its-planning-tier-through-the-fable-planner-agent.md): Fable plans every
  story, by its planning tier, through the Fable planner agent.
- [ADR-1002](1002-opus-plans-and-fable-plans-the-timing-critical-stories-through-plan-fable-and-replan-fable.md): Opus
  plans, and Fable plans the timing-critical stories through `/plan-fable` and `/replan-fable`.
- [Issue #217](https://github.com/NCodeGroup/c64-roms/issues/217), which asks for this rule.
