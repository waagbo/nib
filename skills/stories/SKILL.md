---
name: stories
description: "Keep the user stories true: what each user can do, whether it is implemented, and which tests cover it. Use when something a user can do is planned, built, changed or removed, or when a test that covers it changes."
user-invocable: false
---

# User stories

The user stories say what the system does for the people who use it. Each **story** is one goal of one kind of user, with the **criteria** that make it true, whether each is built, and the tests that would catch it breaking.

## Where they live

`docs/agents/issue-tracker.md` decides it:

- **An issue per story**, when issues live on GitHub or another tracker outside the repository. The tracker is then the only place for them.
- **`docs/user-stories.md`**, when issues are local markdown files, or when no tracker is set up.

A document with user stories in the repository's own form, from before these skills, stays the place: update it and keep its form, with the status and the tests added to each story.

## A story

```markdown
### US-1: <What they can do>

As a <kind of user>, I want <what they do>, so that <why it matters to them>.

**Status:** implemented

| Criterion | Built | Tests |
| --------- | ----- | ----- |
| <What the user sees when it works> | yes | Unit: `<test name>`; Integration: `<test name>` |
| <...> | yes | by hand: [<check>](testing.md#<check>) |
| <...> | no | none |
```

- **Status** follows from the table: `implemented` when every criterion is built, `partly implemented` when some are, `not implemented` when none is.
- **Built** is `yes` when the code on this branch does it, and you saw it: a test that passes, or a run of the system.
- **Tests** lists the test type from `docs/testing.md` and the exact name of each test, so a search finds it. A test covers a criterion when it would fail if the criterion stopped being true: read the test before you name it. A built criterion without a test says `none`, which is a gap worth showing.
- **A criterion** is something the user can observe, in one line. Three to six are normal. More usually means two stories.

## In issues

- **Find** the stories by their title, `Story: <What they can do>`, among the open and the closed issues. The issue's number is the story's number.
- **A new story** has the block above as its body, without the heading and the status line, and the label `enhancement`. Posting is public to everyone who can read the tracker, so show the new stories in one message and post them after the user's yes. An outline the user approved with its stories is that yes.
- **A story from `/nib:user-story`** keeps its text. Its functional requirements are the criteria: add the table at the end of the issue, under `## Status`, with one row for each requirement.
- **Open or closed** is the status. A story closes when all of it is built and has landed on the main branch, and opens again when it gets a criterion that is not built.
- **`docs/user-stories.md` beside such a tracker** is left from an earlier version. Offer to post its stories as issues, to delete the file, and to correct what `docs/agents/domain.md` says about it. Until the user agrees, keep the file true.

## In `docs/user-stories.md`

The file opens with `# User stories` and the line "What users can do, what is built, and which tests cover it.", and has a `## <Kind of user>` heading for each kind.

It describes its own branch, so a feature's stories become true on the main branch when the feature merges. A story someone is building names its issue: `**Status:** not implemented (journal/dark-mode/outline.md)`.

A number is never reused, because issues refer to it. Take the next one after the highest the file ever had: `git log --all -p -- docs/user-stories.md` shows the deleted ones.

Done when every story you touched has a status that matches its table, every test named exists and passes, and the change is on the tracker or ready to commit.
