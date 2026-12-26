# Issue tracker: GitHub

The issues and the specifications of this repository are GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Make an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for a body with more than one line.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **Edit the body of an issue**: `gh issue edit <number> --body-file <file>`. The file contains the full new body.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`. Add the applicable `--label` and `--state` filters.
- **Write a comment on an issue**: `gh issue comment <number> --body "..."`
- **Add or remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: write the explanation with `gh issue comment <number> --body "..."`, then run `gh issue close <number>`. On a closed issue, `gh issue close --comment` does not write the comment, and its exit code is 0.

Get the repository from `git remote -v`. In a clone, `gh` does this automatically.

Make issues only in the repository of the user. Never make an issue in `waagbo/nib`, the source of these skills, unless the user owns it. In a fork, the default of `gh` can be the upstream repository. Before the first `gh issue create` of a session, run `gh repo view --json nameWithOwner`. If the result is not the repository of the user, ask the user.

## Pull requests in triage

**PRs as a request surface: no.** _(Write `yes` if external PRs are feature requests in this repository. `/nib:triage` reads this setting.)_

If the value is `yes`, PRs get the same labels and states as issues. Use the `gh pr` commands:

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments`, and `gh pr diff <number>` for the diff. Without a terminal, `--comments` prints only the comments, not the body.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment, label, close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

On GitHub, issues and PRs use the same numbers, so `#42` can be an issue or a PR. Run `gh pr view 42` first. If it finds nothing, run `gh issue view 42`.

## When a skill tells you to "publish to the issue tracker"

Make a GitHub issue.

## When a skill tells you to "get the issue"

Read it as **Read an issue** above tells you.
