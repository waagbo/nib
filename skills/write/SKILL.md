---
name: write
description: "Step 3: build the next slice, then revise the outline."
disable-model-invocation: true
---

Build one **slice** per run, or one **batch** of parallel slices when the user agrees to it, in the issue's own **worktree**.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:setup`.

## 1. Enter the worktree

Each issue is built in its own worktree, on its own branch, so the main checkout stays free for other work. Name both after the issue the user references: `42-dark-mode`, or the feature folder of a local outline. If the reference is ambiguous, ask.

When `git worktree list` shows that worktree, use it. Otherwise create it at `../<repository>.worktrees/<name>`, cut from the current `HEAD`. A new worktree holds only what git tracks: install the dependencies, and copy the ignored files the tests need from the main checkout.

Switch the session into the worktree: with the harness's worktree tool when it has one (in Claude Code, `EnterWorktree` with the worktree's path), otherwise with `cd`. Done when `git rev-parse --show-toplevel` prints the worktree's path. Everything that follows happens there.

## 2. Pick the slice

Fetch the issue from the issue tracker. Read a local outline from the worktree, where earlier runs revised it. An outline's slice is its first unticked one. Any other issue, such as a triaged one carrying an agent brief, is itself the slice.

When that slice and the unticked one after it are both marked `(parallel)`, they start a **batch**, which runs on through every unticked parallel slice directly after them. Ask the user before taking it, through the harness's question dialog when it has one (`AskUserQuestion` in Claude Code). Name each slice, and recommend the batch: "Slices 2, 3 and 4 can be built together, each by its own subagent. Build all three now, or only slice 2?" The run takes the slices the user picks. A single slice is built in this session, and the others wait for a later run.

State the title of each slice picked, and note the current `HEAD` commit before the first edit.

## 3. Build

Call the Skill tool with "nib:tdd" where possible, at the seams the outline agreed.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

When the build contradicts one of the outline's decisions, stop and put the contradiction to the user before building around it.

Commit your work to the current branch.

A **batch** builds in subagents, one per slice, dispatched together. Start each with a fresh context window, in its own worktree on its own branch cut from the commit noted in step 2. Brief it with the outline, its slice, and the four rules above; where a rule says stop, the subagent returns the contradiction to you, and you put it to the user. When every subagent has returned, merge each branch into the current branch and run the full test suite on the result. Once the suite passes, remove each subagent's worktree and delete its branch with `git branch -d`. A merge conflict means the slices were not parallel: resolve a mechanical one, and put any other to the user.

## 4. Review

Call the Skill tool with "nib:code-review", giving it the commit noted in step 2 as the fixed point and the slice, or every slice of the batch, as the specification. Fix what it finds and commit again.

## 5. Revise the outline

An outline is a draft that each slice corrects. Edit it on the issue tracker:

- Tick each slice built.
- Move each open question the build answered into Decisions, with its answer.
- Rewrite the remaining slices to fit what the build taught (reorder, split, merge, drop, add, re-mark as parallel), and give the next slice or batch exact acceptance criteria.

An issue that was itself the slice leaves nothing to revise.

Report what was built, the branch it is on, every change made to the outline, and the next slice or batch, which the user starts with `/nib:write` in a fresh session. When no slice remains, say the outline is complete and ask how to land the branch: a pull request, written with the Skill tool's "nib:pr", or a merge into the branch it was cut from.
