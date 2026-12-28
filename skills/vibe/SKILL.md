---
name: vibe
description: "Vibe Step 2: build a user story in two automated passes."
disable-model-invocation: true
---

# Vibe

Build one **user story** in two **passes**, each by a fresh agent: a developer builds it, then a QA developer goes over it a second time. You prepare the ground, start the passes and check their work. The user is asked nothing until both passes are done.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:setup` in the same session.

## 1. Prepare

Fetch the story the user references from the issue tracker. An issue without Functional Requirements and Technical Requirements leaves too much to guess: name what is missing, and stop with this line:

> Next step: Run `/nib:user-story` in the same session.

Read `../implement/SKILL.md` from this skill's folder. You need three parts of it, and the passes replace the rest: its step 1, the **Push** paragraph of its step 5, and its step 6.

Enter the story's worktree the way its step 1 says, and note the `HEAD` commit.

## 2. Run the passes

Run each pass in a subagent with a fresh context window, in the story's worktree, the second after the first. Its brief is the text below and nothing more, with the blanks filled in. `<story>` is the issue's reference and the command or path that reads it.

**Pass 1, the developer:**

> Build what is described in `<story>`. Work test-first, with the nib:tdd skill. Also build the architecture overview and the test overview, with the nib:architecture and nib:testing skills.

**Pass 2, the QA developer:**

> You are a QA developer. You are doing a second development pass on this application, to ensure that it is correct and to maintain high code quality. What it should do is described in `<story>`, and the first pass is every commit after `<noted commit>`. Work test-first, with the nib:tdd skill. Keep the architecture overview and the test overview true, with the nib:architecture and nib:testing skills.

**Both briefs end with:**

> Work in `<worktree>`. Nobody answers questions during this pass. Make every decision yourself, also where a skill tells you to ask or to confirm, such as where the tests go. Commit your work to the current branch, and leave pushing and the issue to me. Return the decisions you made, what you fixed, and what is not finished.

The QA developer judges the code, so what pass 1 returned stays with you, faults you noticed included.

After each pass, check it yourself: everything is committed, and the type check, the build and the full test suite pass. When something fails, send the same agent the output, and check again. A failure that is still there after three rounds ends the run: go to step 3 and report it.

## 3. Finish

Hold the story's requirements against the tests, and note each requirement that no test proves.

When the story is an issue on a tracker outside the repository, or the repository has `docs/user-stories.md`, call the Skill tool with "nib:stories" for what the passes built. Commit a changed file.

Push the branch and name it on the issue, the way the **Push** paragraph says. Then report, in this order:

1. What works now, and how to try it.
2. What is not finished, and the requirements without a test.
3. The decisions the passes made where the story was silent.
4. What the second pass fixed.

When both passes are done and their checks hold, ask how to land the branch, and land it as step 6 of `implement` says.
