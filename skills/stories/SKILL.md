---
name: stories
description: "Keep docs/user-stories.md true: what each user can do, if it is built, and which tests examine it. Use when you plan, build, change or remove something that a user can do, or when one of its tests changes."
user-invocable: false
---

# User stories

`docs/user-stories.md` tells what the system does for the people who use it. Each **story** is one goal of one type of user. It has the **criteria** that make the story true. It shows which criteria are built, and the tests that fail if a criterion stops being true.

Call the Skill tool with "nib:technical-english", and write the stories in that language. The sentence "As a …, I want …, so that …" is the usual form of a story, so keep it.

```markdown
# User stories

What users can do, what is built, and which tests examine it.

## <Type of user>

### US-1: <What they can do>

As a <type of user>, I want <what they do>, so that <why it is important to them>.

**Status:** implemented

| Criterion | Built | Tests |
| --------- | ----- | ----- |
| <What the user sees when it works> | yes | Unit: `<test name>`; Integration: `<test name>` |
| <...> | yes | by hand: [<check>](testing.md#<check>) |
| <...> | no | none |
```

- **Status** comes from the table. It is `implemented` when all criteria are built, `partly implemented` when some are built, and `not implemented` when none is built. If work on the story is in progress, the status also names the issue: `**Status:** not implemented (#42)`.
- **Built** is `yes` when the code on this branch does it and you saw it. A test passed, or you ran the system. The document describes its own branch. Thus the stories of a feature become true on the main branch when you merge the feature.
- **Tests** gives the test type from `docs/testing.md` and the exact name of each test, so that a search finds it. Read a test before you name it. A test belongs to a criterion if the test fails when the criterion stops being true. If a built criterion has no test, write `none`. This shows an important gap.
- **A criterion** is one thing that the user can see, in one line. Three to six criteria are usual. If there are more, the text usually contains two stories.
- **A number** is permanent, because issues refer to it. Use the number after the highest number that the file ever had. `git log --all -p -- docs/user-stories.md` shows the deleted numbers.

If the repository already has a document with user stories, update that document and keep its structure. Add the status and the tests to each story.

You are done when these conditions are true:

- Each story that you changed has a status that agrees with its table.
- Each test that you named exists and passes.
- The change is ready to commit.
