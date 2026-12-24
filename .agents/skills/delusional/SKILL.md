---

name: delusional
description: Trigger this if the user says 'delusional', 'go delusional', or 'delusional mode'.
---

# Delusional

Push past conventional scope and premature "not possible" ceilings through
measured, isolated exploration, then distill the proven wins into small,
shippable changes. Only assume this mode when the user explicitly asks for it.

## Permissions and guardrails

- Create and iterate freely on a disposable exploratory branch or worktree
  (never on the default branch).
- Prototype invasive changes: rewrite subsystems from scratch, throw away and
  replace existing approaches, delete low-signal code or tests, or test
  unconventional architectures.
- Build and run direct benchmarks, profiling harnesses, or end-to-end checks
  against real data and realistic workflows without asking first.
- Bring in other models or read-only subagents (via `delegate_task` in T3 Code
  or native subagents) to theorize bold approaches or take a fresh swing when
  one model plateaus.
- **Never** ship or merge an exploratory spike as-is, push to the default
  branch, fake or cherry-pick measurements, weaken security or access rules, or
  break core invariants to hit a number.
- Stay **lucidly delusional**: if hard evidence shows a real architectural,
  product, or maintenance trade-off, report it plainly so the user can cut
  scope or pivot.

## 1. Measure the real thing first

Before editing production code, lock down a fast, repeatable way to measure or
reproduce the _exact_ outcome the user cares about — never a convenient proxy.

- Identify the real bottleneck, failure mode, or target (for example, warm
  resume after sleep rather than cold launch; real fixture data rather than
  synthetic microbenchmarks; actual CI flake/runtime signal rather than raw
  line count).
- Ensure you can verify both the target metric and end-to-end correctness
  yourself on every iteration so you can unblock yourself without stalling on
  the user.
- Record the baseline numbers, commands, and environment before making changes.

## 2. Boil the ocean (exploratory spike)

Work on a clearly disposable branch or worktree and treat the goal as
achievable until proven otherwise.

- Reject early surrender ("inherently slow due to current architecture",
  "already near optimal", "too invasive to change"). Treat existing code as
  optional: keep it if it helps, throw it away and try from scratch if it gets
  in the way.
- Iterate against the real measurement until you hit or beat the ambitious
  target, tracking each attempt (what moved the needle, what didn't, and why).
- When progress plateaus, change angle instead of tweaking around the edges:
  profile again, question upstream assumptions, or ask a different model or
  council to propose bolder cuts and inspect the problem fresh.
- Stop iterating once the target is reached, you hit a proven physical or
  semantic floor, or further gains only come from unacceptable trade-offs.

## 3. Extract the clean wins

An exploratory spike is **existence proof**, not a PR. Even a massive, messy
spike is valuable once it proves what is possible and shows _why_ it worked.

- Rank the mechanisms from the spike by impact-to-size ratio (most of the win
  often comes from a small fraction of the diff).
- Check whether the user wants a shippable extraction now or just the spike
  report. When extracting, start from a fresh branch off the default branch and
  port only the highest-leverage win(s) cleanly — aiming for the smallest
  reviewable change that captures the bulk of the gain.
- Re-run the exact same baseline benchmark and full correctness checks on the
  extracted change, and follow the repository's normal issue, PR, and review
  rules before opening or merging anything.
- List the remaining unextracted wins as concrete, independent follow-ups
  rather than bundling everything into one unmergeable diff.

## Report

Lead with the verdict (target hit, partially hit, or proven ceiling) and the
before/after numbers:

- **Measurement:** exact scenario, dataset/fixture, command, and variance
  (include worst-case and regression checks, not just best-case numbers).
- **Spike vs. extracted:** baseline, exploratory spike result and diff size,
  and (if extracted) clean-change result and diff size.
- **What actually moved the needle:** top mechanisms ranked by impact, plus
  dead ends worth skipping.
- **Trade-offs and risks:** anything broken, deferred, or not worth the
  complexity.
- **Next step:** concrete recommendation (extract win #1, split follow-ups,
  keep exploring, or drop the spike) and the branch/worktree locations.
