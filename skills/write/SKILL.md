---
name: write
description: "Step 3: build the next slice, then revise the outline."
disable-model-invocation: true
---

Build one **slice** per run, or a **batch** of slices when the user agrees to it, in the issue's own **worktree**.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:setup`.

## 1. Enter the worktree

Each issue is built in its own worktree, on its own branch, so the main checkout stays free for other work. Name the worktree after the issue the user references: `42-dark-mode`, or the feature folder of a local outline. If the reference is ambiguous, ask.

When `git worktree list` shows that worktree, use it. Otherwise note the main checkout's current `HEAD` commit, then create the worktree with the harness's own worktree tool, leaving the location, the branch name and everything else to its defaults. In a harness without such a tool, run `git worktree add -b <name> ../<repository>.worktrees/<name>`. The harness may cut the branch from another commit: when the new branch lacks the noted commit, merge it in. A new worktree holds only what git tracks: install the dependencies, and copy the ignored files the tests need from the main checkout.

Switch the session into the worktree with that same tool, otherwise with `cd`. Done when `git rev-parse --show-toplevel` prints the worktree's path. Everything that follows happens there.

## 2. Pick the slice

Fetch the issue from the issue tracker. Read a local outline from the worktree, where earlier runs revised it. An outline's slice is its first unticked one. Any other issue, such as a triaged one carrying an agent brief, is itself the slice.

The unticked slices directly after it join it in a **batch** when they are settled: their behaviour is clear and no open question hangs on them. Plan how the batch builds:

- **In parallel**: neighbouring slices marked `(parallel)`, once the code confirms they share no module and no part of the domain.
- **In order**: every other slice, and any whose overlap you cannot rule out.

Ask the user before taking a batch, through the harness's question dialog when it has one (`AskUserQuestion` in Claude Code). Name each slice, say how the batch builds, and recommend it: "Slices 2, 3 and 4 can be built in this run, each by its own subagent. Slice 2 goes first, then 3 and 4 in parallel. Build all three, or only slice 2?" The run takes the slices the user picks. A single slice is built in this session, and the others wait for a later run.

State the title of each slice picked, and note the current `HEAD` commit before the first edit.

## 3. Build

Call the Skill tool with "nib:tdd" where possible, at the seams the outline agreed.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

When the build contradicts one of the outline's decisions, stop and put the contradiction to the user before building around it.

Commit your work to the current branch.

A **batch** builds in subagents, one per slice, while you orchestrate. Start each with a fresh context window, and brief it with the outline, its slice, and the four rules above; where a rule says stop, the subagent returns the contradiction to you, and you put it to the user.

- **In order**: dispatch one subagent at a time, in the issue's worktree. Take its slice through steps 4 and 5, then note the new `HEAD` and brief the next subagent from the revised outline. When the revision changes what a picked slice delivers, put the change to the user before building it.
- **In parallel**: dispatch the subagents together, each in its own worktree, made the way step 1 makes one, on a branch that contains the commit noted last. When every one has returned, merge each branch into the current branch and run the full test suite on the result. Once the suite passes, remove each subagent's worktree and delete its branch with `git branch -d`. A merge conflict means the slices overlapped: resolve a mechanical one, and put any other to the user. The merged slices then take steps 4 and 5 together, as one turn in the order.

## 4. Review

Call the Skill tool with "nib:code-review", giving it the commit noted last as the fixed point and the slice, or every slice just merged, as the specification. Fix what it finds and commit again.

## 5. Revise the outline

An outline is a draft that each slice corrects. Edit it on the issue tracker:

- Tick each slice built.
- Move each open question the build answered into Decisions, with its answer.
- Rewrite the remaining slices to fit what the build taught (reorder, split, merge, drop, add, re-mark as parallel), and give the next slice or batch exact acceptance criteria.

An issue that was itself the slice leaves nothing to revise.

When every slice the run took is built, report what was built, the branch it is on, every change made to the outline, and the next slice or batch, which the user starts with `/nib:write` in a fresh session. When no slice remains, say the outline is complete and ask how to land the branch: a pull request, written with the Skill tool's "nib:pr", or a merge into the branch it was cut from.
