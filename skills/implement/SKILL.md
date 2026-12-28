---
name: implement
description: "Step 3: build the next slice, then revise the outline."
disable-model-invocation: true
---

Build one **slice** per run, or a **batch** of slices when the user agrees to it, in the issue's own **worktree**.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:setup` in the same session.

## 1. Enter the worktree

Each issue is built in its own worktree, on its own branch, so the main checkout stays free for other work. Name the worktree after the issue the user references: `42-dark-mode`, or the folder of a local issue. If the reference is ambiguous, ask.

First remove the worktrees that have landed, the way step 6 says. Match each worktree's name to an issue on the issue tracker: a worktree without one is the user's own, so leave it alone. One with an issue has landed when its pull request is merged and holds every commit on its branch.

Then find the issue's **branch**. `/nib:outline` or an earlier run may have made it, here or on another machine, so run `git fetch` first when the repository has a remote. It is the branch on the issue's `Branch:` line, otherwise the one named after the issue, with or without a prefix such as `worktree-`. Note the main checkout's current `HEAD` commit, and take the first case that fits:

- **The worktree exists** in `git worktree list`: use it. Fast-forward it when the remote is ahead.
- **Only the branch exists**, here or on the remote: run `git worktree add <path> <branch>`, with a path in the folder where the harness keeps its worktrees (`.claude/worktrees/` in Claude Code).
- **Neither exists**: create the worktree with the harness's own worktree tool, leaving the location, the branch name and everything else to its defaults. In a harness without such a tool, run `git worktree add -b <name> ../<repository>.worktrees/<name>`.

A worktree you just made can lack the noted commit: merge it in. It also holds only what git tracks: install the dependencies, and copy the ignored files the tests need from the main checkout.

Switch the session into the worktree with that same tool, otherwise with `cd`. Done when `git rev-parse --show-toplevel` prints the worktree's path. Everything that follows happens there.

A cloud session may be told to push only the branch it started on. Its checkout is its own already, so build there, without a worktree: merge the issue's branch into the session's branch, which is the issue's branch from then on.

## 2. Pick the slice

Fetch the issue from the issue tracker. Read a local outline from the worktree, where earlier runs revised it. In an issue with a list of slices, the slice is the first unticked one. Any other issue, such as a bug or a triaged one carrying an agent brief, is itself the slice.

Answer an open question yourself when the answer is cheap to change later, such as the length of a text: take the answer that loses no data and builds the least, and list it in the report. Any other open question is the user's, asked before its slice is built.

The unticked slices directly after it join it in a **batch** when they are settled: their behaviour is clear and no open question of the user's hangs on them. Plan how the batch builds:

- **In parallel**: neighbouring slices marked `(parallel)`, once the code confirms they share no module and no part of the domain.
- **In order**: every other slice, and any whose overlap you cannot rule out.

Ask the user before taking a batch, through the harness's question dialog when it has one (`AskUserQuestion` in Claude Code). Name each slice, say how the batch builds, and recommend it: "Slices 2, 3 and 4 can be built in this run, each by its own subagent. Slice 2 goes first, then 3 and 4 in parallel. Build all three, or only slice 2?" The run takes the slices the user picks. A single slice is built in this session, and the others wait for a later run.

State the title of each slice picked, and note the current `HEAD` commit before the first edit.

## 3. Build

Call the Skill tool with "nib:tdd" where possible, at the seams the outline agreed.

Run typechecking regularly, single test files regularly, and the full test suite once at the end. `docs/testing.md` has the commands, when the repository has it. Keep each command under five minutes, and split a longer run into several: an agent that waits longer pays for its whole context again.

A new browser test can pass by luck. Once the slice is built, run its new browser tests ten times in a row, picked by name so that nothing else runs along. One failure means a cause to find, in the test or in the code: a longer wait or a second try only hides it. After the fix, repeat only the test that failed.

When the build contradicts one of the outline's decisions, stop and put the contradiction to the user before building around it.

Commit your work to the current branch.

A **batch** builds in subagents, one per slice, while you orchestrate. Start each with a fresh context window, and brief it with the outline, its slice, and the five rules above; where a rule says stop, the subagent returns the contradiction to you, and you put it to the user. Have each return the choices it made where the outline was silent.

- **In order**: dispatch one subagent at a time, in the issue's worktree. Take its slice through steps 4 and 5, then note the new `HEAD` and brief the next subagent from the revised outline. When the revision changes what a picked slice delivers, put the change to the user before building it.
- **In parallel**: dispatch the subagents together, each in its own worktree, made the way step 1 makes one, on a branch that contains the commit noted last. When every one has returned, merge each branch into the current branch and run the full test suite on the result. Once the suite passes, remove each subagent's worktree and delete its branch with `git branch -d`. A merge conflict means the slices overlapped: resolve a mechanical one, and put any other to the user. The merged slices then take steps 4 and 5 together, as one turn in the order.

## 4. Review

Judge the size of the run by its diff since the commit noted last. It is **small** when it changes fewer than 100 lines outside tests and documents, and touches no access check, no secret and no data migration.

Call the Skill tool with "nib:code-review", giving it the commit noted last as the fixed point and the slice, or every slice just merged, as the specification. Say so when the run is small: one reviewer then covers both axes. Then work through its findings in this order:

1. **Structure**: split a file with several jobs (Divergent Change), and simplify a thing described by several flags, in this run. The next slice builds on that file, and most faults are easier to fix after it.
2. **Faults**: choose the simpler design that rules a fault out over a flag that handles it. One test proves the fix.
3. **Untested behaviour**: write the test for every behaviour reported as untested, by the rules of step 3.

A finding marked **rare** goes into `docs/testing.md` as not covered and into your report, and the code stays as it is.

When this changed the code or a test, run typechecking and the full test suite again, and commit once both pass.

## 5. Revise the outline

First prove every acceptance criterion of the slice: by a test that passes, or by a check you run yourself on the running system. For a criterion marked `(by hand)`, give the user the steps and ask whether it passed. A slice with an unproven criterion stays unticked, and you tell the user which one.

Then look at the screens again when the run changed a style or a component that several of them share, at any step. Look at every screen that uses it on the running system, in a wide and in a narrow window, with a long word in each text. A fix made here or during the proof can break another screen: after it, look again and run the full test suite.

An outline is a draft that each slice corrects. Edit it on the issue tracker:

- Tick each slice proven.
- Move each open question the build answered into Decisions, with its answer.
- Rewrite the remaining slices to fit what the build taught (reorder, split, merge, drop, add, re-mark as parallel), and give the next slice or batch exact acceptance criteria: what the user gets, and who may not do it. `/nib:outline` went through the test list of "nib:tdd" for the whole feature, so add what can go wrong only where the slice brings something new, such as the first connection to another system.

Then bring the documents up to date, and commit them:

- **Testing**, after every run: call the Skill tool with "nib:testing" for the tests and manual checks this run added or changed, and the gaps it leaves. When `docs/testing.md` is missing, write it. After a small run, correct the lines of an existing file yourself, without the skill.
- **Architecture**, when the repository has an architecture or security diagram and the run built something marked planned there, or changed the structure or its security in any other way: call the Skill tool with "nib:architecture".
- **User stories**, when the repository keeps them (`Story:` issues on a tracker outside the repository, or `docs/user-stories.md`) and the run built, changed or tested something a story describes: call the Skill tool with "nib:stories".

Commit the revision of a local outline, which is a file in the worktree. An issue that was itself the slice has no outline to revise: tick the acceptance criteria in its body instead.

**Push** the branch with `git push -u origin <branch>` when the repository has a remote, also when a run stops early: the next session may be on another machine, and finds only what was pushed. Name the branch on a `Branch:` line at the top of the issue, unless the issue is a file on that branch. When the push is refused, tell the user that the work exists only here.

When every slice the run took is built, report what was built, the branch it is on, the choices made where the outline was silent, and every change made to the outline. While a slice remains, name the next slice or batch and end with this line:

> Next step: Run `/nib:implement <reference>` in a new fresh session.

## 6. Land the branch

When no slice remains, say the outline is complete and ask how to land the branch. The issue closes when its work lands, and so does each user story issue that is now built in full: close a local one in a commit on this branch, any other as below.

- **Pull request**, written with the Skill tool's "nib:pr". Keep the worktree, because review fixes happen there. The first `/nib:implement` or `/nib:vibe` after the merge removes it, and closes the issue if it is still open and no slice remains.
- **Merge** into the branch it was cut from. Then close the issue, switch the session back to the main checkout and remove the worktree.

To remove a worktree, run `git worktree remove <path>`, then delete its branch: `git branch -d` after a merge, `git branch -D` after a merged pull request, whose squashed commits `-d` does not recognise. Delete the branch on the remote too, once the remote holds the merge. Leave a worktree in place, and tell the user, when git refuses because it holds uncommitted work or when a running session has it locked. A lock whose session has ended is stale: clear it with `git worktree unlock`.
