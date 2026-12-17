# Agent instructions

Follow [CONTRIBUTING.md](CONTRIBUTING.md). It has the PR rules, local checks and project conventions.

Every change goes through one agreed issue → triage → PR → babysit → merge. [.agents/skills/issue-to-merge](.agents/skills/issue-to-merge/SKILL.md) says who does each step and how.

A PR labelled `size:L` or larger (100 or more changed lines) needs a council review with every reviewer at 9/10 or higher before it merges. Smaller PRs don't. For visible changes at every size, include an independent product and UX assessment in normal review alongside CI. One existing council member covers it on large PRs. The skill has the details.

An agent that takes an issue works on it until the issue closes, with every task-list box ticked by a merged PR. The skill's merge step says when it may stop early.

## PR descriptions

Use [.github/pull_request_template.md](.github/pull_request_template.md) and [the evidence rules](CONTRIBUTING.md#show-that-it-works). Link one agreed issue with `Fixes #<n>`. Explain one problem, how to reproduce it, what you tried and what you observed.

Include a matched Before | After screenshot pair per affected surface for `src/client/resources/web/` and `desktop/`, including renames. Declare motion, timing or camera changes and attach a short recording for any of them. Upload files with `gh pr create --attach` or `gh pr edit --attach` and verify that the description renders. Check the current evidence and independent review verdict before merge.
