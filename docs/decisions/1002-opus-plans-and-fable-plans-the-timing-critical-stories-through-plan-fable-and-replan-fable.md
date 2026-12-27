# 1002. Opus plans, and Fable plans the timing-critical stories through /plan-fable and /replan-fable

- **Status:** Accepted (amended by 1037)
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski
- **Amends:** 1000

## Context

[ADR-1000](1000-fable-plans-every-story-by-its-planning-tier-through-the-fable-planner-agent.md) gives every story a
planning tier, bounds Fable by a weekly allowance and records each Fable run in a ledger issue in this repository. It
has Fable plan and re-plan every tier through the `fable-planner` agent, with a runbook in `docs/runbooks/` for each
`plan:fable` story and for each re-plan on Fable, and gives Opus no stage. Only Claude Code has Fable, so under that
record a session in another tool, such as a GitHub Copilot session, plans nothing here, a template update's plan
included; every plan spends a Fable run; and the agent and the runbooks hold the project's own copy of rules that the
template's commands keep current.

The template ships two Claude Code commands that plan on Fable
([ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md) and
[ADR-0909](project-template/0909-a-session-on-any-model-starts-plan-fable-which-hands-the-planning-to-a-subagent-on-fable.md)):
`/plan-fable` plans any work, an issue included, and writes the usual `PLAN.md`, and `/replan-fable` re-plans one step
that two re-plans on Opus left failing, or that needs a design Opus can't settle. A person starts each, from a Claude
Code session on any model: a session on Fable plans itself, and one on another model gathers the facts with Sonnet
subagents and hands the planning to one subagent on Fable. Each stops and says so where Fable isn't available.
NCodeGroup/c64 routes its plans this way, in its ADR-1016, ADR-1031, ADR-1032 and ADR-1034: Opus plans, Fable plans
only the design that is timing-critical or that later work builds on, and Sonnet runs everything else.

## Decision

1. **Opus plans `plan:opus` and `plan:pattern` stories,** through the planning stages of the built-in commands, as
   [ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md) says: `/plan-issue`,
   `/decompose-issue`, `/replan-step`, and the planning inside `/run-issues`, `/run-issues-all-in`, `/run-epic`,
   `/address-feedback` and `/run-feedback`. Sonnet runs every other stage, and a coordinating command starts on Sonnet.
2. **`plan:fable` is for design that is timing-critical or that later stories build on,** where a wrong choice is
   expensive to undo: the KERNAL's memory layout, vectors and jump table; the serial bus protocol and its timing; the
   1541 DOS's disk format, GCR and drive timing; interrupt and raster-timed code; the machine the ROMs are tested on;
   a story that writes a design document. Writing, amending or superseding a decision record is no criterion of its
   own: a story whose work includes a record is `plan:fable` only when its content, need or topic meets one of these,
   and otherwise `plan:opus`, or `plan:pattern` when an earlier plan set the pattern. A `plan:opus` story is raised
   to `plan:fable` only when it needs a timing-critical design.
3. **Marcin starts each Fable run with a template command,** from a Claude Code session on any model, as ADR-0908 and
   ADR-0909 say: `/plan-fable #<n>` plans one `plan:fable` story, and `/replan-fable <N>` re-plans one step. No
   coordinating command and no agent starts a Fable run, and the project keeps no agent and no runbook for one. A
   Fable plan is executed, reviewed and landed as any plan, from a session on Sonnet.
4. **The ladder is the template's, on every tier:** `/orchestrate-plan`, or the coordinator of `/run-issues`,
   re-plans a step marked `[?]` or `[!]` on Opus up to twice; after that, or when a re-plan needs a timing-critical
   design, Marcin runs `/replan-fable <N>`, which re-plans the step on Fable up to twice; a step that still fails
   after that stops the session, which asks Marcin.
5. **A Fable run stays small as the commands keep it:** one run plans one story or re-plans one step, and its Sonnet
   subagents gather the story's acceptance, the files involved, the failing output and the cited passages of the
   sources into `PLAN-CONTEXT.md`.
6. **The tiers, the weekly allowance and the ledger hold as ADR-1000 says.** After each `/plan-fable` or
   `/replan-fable` run, Marcin, or a Sonnet session he asks, adds its comment to the open issue titled
   `Ledger: Fable runs` in this repository.

ADR-1000 decisions 2, 3, 5 and 7 read as this record says. Its decisions 1 and 4 hold without their clause on decision
records, its decision 6 holds with a tool without Fable doing everything but a Fable run, and its decision 8 holds.

## Options considered

- **ADR-1000 as written, Fable for every plan through the `fable-planner` agent and the runbooks.** Rejected: a
  session without Fable can't plan here at all, every plan spends the allowance, and the project keeps its own copy of
  rules the template's commands keep current.
- **A change to a decision record as a `plan:fable` criterion.** Rejected: most records settle a process, a convention
  or a tool choice, whose plan is no harder than the stories around it, and the other criteria already name the
  designs that need Fable.
- **The template's routing alone, Opus for every plan.** Rejected: a ROM's design errors surface late, in the software
  that fails on it, and the timing-critical designs are where a wrong plan costs the most.
- **Opus plans, and Marcin plans the `plan:fable` stories on Fable with the template's commands, under ADR-1000's
  tiers, allowance and ledger (chosen).**

## Consequences

- `AGENTS.md`'s Models line, its "Model routing and Fable budget" section and its list of overrides name the
  commands, and the repository holds no `fable-planner` agent and no `docs/runbooks/` folder.
- ADR-1000 stays as written beyond its status line, which names this record, and the entry of its References that
  names the runbooks, as text rather than links.
- A session in any tool plans a `plan:opus` or `plan:pattern` story, a template update's plan included; a `plan:fable`
  story and a Fable re-plan need Claude Code.
- `/run-issues`, `/run-issues-all-in` and `/run-epic` plan on Opus, so they take no `plan:fable` story.
- No coordinator writes the ledger, so its comment is a step Marcin takes, or asks a Sonnet session to take, after
  each run.

## References

- [ADR-1000](1000-fable-plans-every-story-by-its-planning-tier-through-the-fable-planner-agent.md): the planning tiers,
  the Fable allowance and the ledger.
- "Model routing and Fable budget" in [AGENTS.md](../../AGENTS.md#model-routing-and-fable-budget).
- The template's [ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md),
  [ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md) and
  [ADR-0909](project-template/0909-a-session-on-any-model-starts-plan-fable-which-hands-the-planning-to-a-subagent-on-fable.md).
- NCodeGroup/c64's ADR-1016, ADR-1031, ADR-1032 and ADR-1034, which route that repository's plans the same way.
- [#36](https://github.com/NCodeGroup/c64-roms/issues/36), the issue this record answers.
