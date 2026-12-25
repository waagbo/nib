---
name: stories
description: "Keep docs/user-stories.md true: what each user can do, whether it is implemented, and which tests cover it. Use when something a user can do is planned, built, changed or removed, or when a test that covers it changes."
user-invocable: false
---

# User stories

`docs/user-stories.md` says what the system does for the people who use it. Each **story** is one goal of one kind of user, with the **criteria** that make it true, whether each is built, and the tests that would catch it breaking.

```markdown
# User stories

What users can do, what is built, and which tests cover it.

## <Kind of user>

### US-1: <What they can do>

As a <kind of user>, I want <what they do>, so that <why it matters to them>.

**Status:** implemented

| Criterion | Built | Tests |
| --------- | ----- | ----- |
| <What the user sees when it works> | yes | Unit: `<test name>`; Integration: `<test name>` |
| <...> | yes | by hand: [<check>](testing.md#<check>) |
| <...> | no | none |
```

- **Status** follows from the table: `implemented` when every criterion is built, `partly implemented` when some are, `not implemented` when none is. A story someone is building also names its issue: `**Status:** not implemented (#42)`.
- **Built** is `yes` when the code on this branch does it, and you saw it: a test that passes, or a run of the system. The document describes its own branch, so a feature's stories become true on the main branch when the feature merges.
- **Tests** lists the test type from `docs/testing.md` and the exact name of each test, so a search finds it. A test covers a criterion when it would fail if the criterion stopped being true: read the test before you name it. A built criterion without a test says `none`, which is a gap worth showing.
- **A criterion** is something the user can observe, in one line. Three to six are normal. More usually means two stories.
- **A number** is never reused, because issues refer to it. Take the next one after the highest the file ever had: `git log --all -p -- docs/user-stories.md` shows the deleted ones.

When the repository already has a document with user stories, update that one and keep its form, with the status and the tests added to each story.

Done when every story you touched has a status that matches its table, every test named exists and passes, and the change is ready to commit.
