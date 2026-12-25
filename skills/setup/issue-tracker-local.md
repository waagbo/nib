# Issue tracker: Local Markdown

Issues and specifications for this repository live as markdown files in `journal/`. Keep them after the work lands: the journal is the history of how each feature was built.

## Conventions

- One feature per directory: `journal/<feature-slug>/`
- The outline is `journal/<feature-slug>/outline.md`: the specification and its slices in one file, edited in place as slices land
- Any other issue is its own file in that directory
- Triage state is recorded as a `Status:` line near the top of each issue file (see `triage-labels.md` for the role strings)
- Close an issue by setting its `Status:` line to `done`; the file stays
- Comments and conversation history append to the bottom of the file under a `## Comments` heading

## When a skill says "publish to the issue tracker"

Create a new file under `journal/<feature-slug>/` (creating the directory if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.
