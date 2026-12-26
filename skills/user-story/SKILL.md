---
name: user-story
description: "Optional: add, change or delete a user story."
disable-model-invocation: true
---

# User story

Call the Skill tool with "nib:stories". It gives the format of `docs/user-stories.md` and the rules that keep it true. The words of the user tell you what to do. The user can name a story by its number or by its topic. If more than one story agrees with the words, ask which one.

## Add

Look for a story that already contains the goal. If there is one, propose to change that story.

If there is none, write the full story yourself with the words of the glossary. If the user did not give all the facts, use your best estimate. Show the story, tell the user which parts are estimates, and ask what to correct. Each story has one goal. If there are two goals, propose two stories.

Read the code before you write the status, because the system possibly does a part of the story now.

If the goal is not clear after one round, a story is not sufficient. Tell the user to run `/nib:sketch`.

## Change

Show the story before and after the change, and ask the user to agree. An edit changes what the user asks for. It does not change what is built. Compare each changed criterion with the code and the tests again, and write what you find in its columns.

## Delete

Show the story. Show also what remains without it: the code, the tests, and the open issues that name it. Ask the user to agree, then remove the story. The code stays. If the user also wants to remove the code, that is a separate task. Then tell the user to run `/nib:sketch`.

## Update the file

Do this when the user names no story, or when the file does not exist.

Compare the full file with the code: each criterion, status and test. Then look for things that users can do but that no story describes. Correct the columns, and ask which of the missing stories to add.

## Complete the work

Commit the file, and no other files, on the current branch. If an open issue names a story that you changed or deleted, tell the user which issue. Offer to update it.

Then tell the user the number and the status of the story. If a story is not built, `/nib:sketch US-<number>` starts the work on it.
