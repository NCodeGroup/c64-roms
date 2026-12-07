# 1000. Fable plans every story, by its planning tier, through the Fable planner agent

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** The maintainers
- **Supersedes:** project-template ADR-0097, in part: planning and re-planning run on Fable, not on Opus

## Context

The template plans and re-plans on Opus and runs every other stage on Sonnet
([ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md)), which keeps the template's plan-then-execute split ([ADR-0003](project-template/0003-agent-work-is-planned-on-a-frontier-model-and-executed-on-a-cheaper-one.md)). A ROM's design is
expensive to get wrong: a KERNAL, a BASIC, a character set and a 1541 DOS have to behave as published software
expects, and they are written without opening a Commodore ROM, so no listing settles a design question. A
stronger model, Fable, plans such work better. It is available only in Claude Code, to the maintainer's account,
within a weekly allowance, and no command the template ships names it: each planning command's front matter
names Opus. NCodeGroup/c64 routes its plans by tier, with Fable for the hardest and Opus for the rest; the
maintainer plans this repository on Fable alone.

## Decision

1. **Every story carries one tier label,** set when its epic's stories are written:
   - `plan:fable`: design that is timing-critical or that later stories build on, a story that writes a design
     document, and anything that changes a decision record.
   - `plan:opus`: work whose design a published specification or an earlier design document mostly settles.
   - `plan:pattern`: another member of a family whose first plan is committed as `docs/plans/<family>-<name>.md`
     and named on a `Pattern plan:` line in the story.
2. **Fable plans and re-plans every tier, and does nothing else,** only through the `fable-planner` agent,
   `.claude/agents/fable-planner.md`, which names the model and which a session on Sonnet starts. For a
   `plan:fable` story the session follows a runbook in `docs/runbooks/`: `fable-story.md` to plan and run the
   story, `fable-replan.md` to re-plan one step. For a `plan:opus` or `plan:pattern` story the built-in commands
   plan, and the session starts the agent at the stage where a command says to start a subagent on Opus. Fable
   is never a session's own model, and a planning command is never typed, because its front matter would run it
   on Opus.
3. **Sonnet runs every other stage,** as ADR-0097 says: each coordinating session, executing, reviewing, landing,
   finishing, feedback passes and gates. Opus has no stage, which is where this routing departs from
   NCodeGroup/c64's: the `plan:opus` label names the weight of a story's design and its route, not a model.
4. **A tier is raised, never lowered.** A `plan:pattern` story that does not fit its example becomes `plan:opus`;
   a `plan:opus` story that needs a timing-critical design or a change to a decision record becomes `plan:fable`,
   and its session stops.
5. **The ladder.** A built-in command re-plans a failed step of a `plan:opus` or `plan:pattern` story up to
   twice, then the step goes to `fable-replan.md`. In a `plan:fable` story the executor retries a failed step up
   to twice, Fable re-plans it, and after two re-plans through the runbook that still fail the session asks the
   maintainer.
6. **A missing model stops the session.** Nothing is planned on a weaker model to get around a limit, and a spent
   weekly allowance means plans and re-plans wait. A tool without Fable does everything but a planning stage.
7. **Each runbook run has one purpose and is small.** A Sonnet subagent first writes `PLAN-CONTEXT.md`, an
   untracked file next to `PLAN.md`: the acceptance, the files, the failing output and the cited source
   passages. The planner opens other files only when that is not enough. Context packs, issue filing, runbooks,
   execution, reviews and landing never use Fable.
8. **A ledger issue,** titled `Ledger: Fable runs`, in this repository, gets one comment per Fable run: the date,
   the story, the purpose and the run's token count. The repository is public and has no planning repository
   ([ADR-0057](project-template/0057-planning-is-private-and-execution-is-public.md)), so the share of the
   allowance and any money figure never go there.

## Options considered

- **The template's routing alone, Opus for every plan.** Rejected: a ROM's design errors surface late, in the
  software that fails on it, and the maintainer plans on the strongest model the account has.
- **NCodeGroup/c64's routing unchanged, Opus for `plan:opus` and `plan:pattern`.** Rejected: the maintainer's
  roles give Opus no stage.
- **One planner and no tiers.** Rejected: the tier is what keeps the costly route, a runbook run with its
  context pack, for the stories that need it, and it keeps this repository's stories filed like c64's.
- **Fable as a session's own model.** Rejected: every stage of that session would run on it, and the allowance is
  for planning.
- **Fall back to Opus when the allowance is spent.** Rejected: waiting a week costs less than a wrong design.
- **A planning command of the project's own that names Fable.** Rejected: the coordinating commands hand their
  planning stages to a subagent, and an agent file is what names a subagent's model.
- **c64's three tiers, with Fable in Opus's place, through one agent (chosen).**

## Consequences

- `AGENTS.md` lists this override and carries the rules in a section of its own, so every session in every tool
  follows them.
- A coordinating command's text says Opus where this record says the `fable-planner` agent. `AGENTS.md` wins,
  as the template's instructions say of a project's own rules.
- `/run-epic`, `/run-issues` and `/run-issues-all-in` take no `plan:fable` story, and run on an epic only for
  its other stories, or once its `plan:fable` stories have their pull requests open.
- Nobody types `/plan-issue`, `/replan-step`, `/decompose-issue` or another planning command here: a person asks
  a Sonnet session to run it through the agent, to follow a runbook, or runs a coordinating command.
- A session in a tool without Fable can execute, review and land a plan, and never writes one.
- Every plan and every feedback pass that plans fixes costs a Fable run, so the allowance bounds the week's work.

## References

- "Model routing and Fable budget" in [AGENTS.md](../../AGENTS.md#model-routing-and-fable-budget).
- The runbooks, [fable-story.md](../runbooks/fable-story.md) and [fable-replan.md](../runbooks/fable-replan.md).
- The template's
  [ADR-0003](project-template/0003-agent-work-is-planned-on-a-frontier-model-and-executed-on-a-cheaper-one.md)
  and [ADR-0057](project-template/0057-planning-is-private-and-execution-is-public.md).
