---
name: user-story
description: "Optional: add, change or delete a user story."
disable-model-invocation: true
---

# User story

Call the Skill tool with "nib:stories" for the format of `docs/user-stories.md` and the rules that keep it true. Take what to do from the user's words. They may name a story by its number or by what it is about: ask when more than one fits.

## Add

Look for a story that already covers it, and propose changing that one instead when it does.

Otherwise write the whole story yourself, in the glossary's words, and fill in what the user left out with your best guess. Show it, say which parts are guesses, and ask what to correct. One goal per story: propose a split when there are two.

Check the code before you write the status, because the system may already do some of it.

A goal that is still unclear after one round needs more than a story. Point the user to `/nib:sketch`.

## Change

Show the story before and after, and ask for a yes. An edit changes what is wanted, not what is built: check each changed criterion against the code and the tests again, and set its columns to what you find.

## Delete

Show the story, and what is left behind when it goes: the code that is built, the tests that cover it, and the open issues that name it. Ask for a yes, then remove the story. The code stays. When it should go too, that is work of its own: point the user to `/nib:sketch`.

## Bring up to date

When the user names no story, or the file does not exist yet, check the whole file against the code: every criterion, status and test. Then look for what users can do that no story describes. Correct the columns, and ask which of the missing stories to add.

## Finish

Commit the file and nothing else, on the current branch. When an open issue names a story that changed or went, say which one, and offer to update it. Then tell the user the story's number and status. `/nib:sketch US-<number>` starts the work on one that is not built.
