# Issue tracker: local markdown

The issues and the specifications of this repository are markdown files in `journal/`. Keep them after the work is merged. The journal is the history of how you built each feature.

## Conventions

- Each feature has one folder: `journal/<feature-slug>/`
- The outline is `journal/<feature-slug>/outline.md`. This one file contains the specification and its slices. Edit it when a slice is completed.
- A bug is `journal/<bug-slug>/bug.md`.
- Each other issue is a separate file in the folder of its feature.
- A `Status:` line near the top of each issue file gives the triage state. `triage-labels.md` has the names of the roles.
- A `Category:` line below it gives the type of issue: `bug` or `enhancement`.
- To close an issue, write `done` on its `Status:` line. The file stays.
- Add comments and conversations at the bottom of the file, below a heading `## Comments`.

## When a skill tells you to "publish to the issue tracker"

Make a new file in the folder that the conventions above give. Make the folder if it does not exist.

## When a skill tells you to "get the issue"

Read the file at the path. The user usually gives the path or the number of the issue.

An outline is on the branch of its feature until the feature is merged. If the path does not exist here, read it from that branch with `git show <branch>:<path>`. The branch has the name of the folder of the feature, with or without a prefix.
