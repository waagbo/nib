# Issue tracker: Local Markdown

Issues and specifications for this repository live as markdown files in `journal/`. Keep them after the work lands: the journal is the history of how each feature was built.

## Conventions

- One feature per directory: `journal/<feature-slug>/`
- The outline is `journal/<feature-slug>/outline.md`: the specification and its slices in one file, edited in place as slices land
- A user story is `journal/<feature-slug>/story.md`
- A bug is `journal/<bug-slug>/bug.md`
- Any other issue is its own file in the directory of its feature
- Triage state is recorded as a `Status:` line near the top of each issue file (see `triage-labels.md` for the role strings)
- The kind of issue, `bug` or `enhancement`, is a `Category:` line below it
- Close an issue by setting its `Status:` line to `done`; the file stays
- Comments and conversation history append to the bottom of the file under a `## Comments` heading

## When a skill says "publish to the issue tracker"

Create a new file in the directory the conventions above give it (creating the directory if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

An outline is on the branch of its feature until the feature lands. When the path is missing here, read it from that branch, which is named after the feature's directory, with or without a prefix: `git show <branch>:<path>`.
