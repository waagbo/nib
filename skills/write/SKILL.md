---
name: write
description: "Flow step 3: build the next slice of an outline (or its next batch of parallel slices, or one triaged issue) test-first, review it, commit it, and fold what it taught back into the outline."
disable-model-invocation: true
---

Build one **slice** per run, or one **batch** of parallel slices.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:setup`.

## 1. Pick the slice

Fetch the issue the user references from the issue tracker; if the reference is ambiguous, ask. An outline's slice is its first unticked one. When that slice is marked `(parallel)`, the run takes the whole **batch**: it and every unticked parallel slice directly after it. Any other issue, such as a triaged one carrying an agent brief, is itself the slice.

State the title of each slice picked, and note the current `HEAD` commit before the first edit.

## 2. Build

Call the Skill tool with "nib:tdd" where possible, at the seams the outline agreed.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

When the build contradicts one of the outline's decisions, stop and put the contradiction to the user before building around it.

Commit your work to the current branch.

A **batch** builds in subagents, one per slice, dispatched together. Start each with a fresh context window, in its own worktree on its own branch cut from the commit noted in step 1. Brief it with the outline, its slice, and the four rules above; where a rule says stop, the subagent returns the contradiction to you, and you put it to the user. When every subagent has returned, merge each branch into the current branch and run the full test suite on the result. A merge conflict means the slices were not parallel: resolve a mechanical one, and put any other to the user.

## 3. Review

Call the Skill tool with "nib:code-review", giving it the commit noted in step 1 as the fixed point and the slice, or every slice of the batch, as the spec. Fix what it finds and commit again.

## 4. Fold back

An outline is a draft that each slice corrects. Edit it on the issue tracker:

- Tick each slice built.
- Move each open question the build answered into Decisions, with its answer.
- Rewrite the remaining slices to fit what the build taught (reorder, split, merge, drop, add, re-mark as parallel), and give the next slice or batch exact acceptance criteria.

An issue that was itself the slice has nothing to fold back.

Report what was built, every change made to the outline, and the next slice or batch, which the user starts with `/nib:write` in a fresh session. When no slice remains, say the outline is complete.
