---
name: implement
description: "Step 3: build the next slice, then change the outline to agree with it."
disable-model-invocation: true
---

Build one **slice** in each run. If the user agrees, build a **batch** of slices. Do the work in the **worktree** of the issue.

You must know the issue tracker. If you do not know it, tell the user to run `/nib:setup`.

## 1. Go into the worktree

Each issue has its own worktree and its own branch. Thus the main checkout stays free for other work. Give the worktree the name of the issue that the user refers to: `42-dark-mode`, or the folder name of a local issue. If the reference is not clear, ask the user.

First, remove each worktree whose work is merged. Obey step 6 when you remove it.

Compare the name of each worktree with the issues on the issue tracker. A worktree without an issue belongs to the user, so do not touch it. The work is merged when the pull request of the issue is merged and contains each commit on the branch.

Then find the **branch** of the issue. `/nib:outline` or an earlier run possibly made it, on this machine or on a different machine. If the repository has a remote, run `git fetch` first. The branch is on the `Branch:` line of the issue. If there is no such line, the branch has the name of the issue, with or without a prefix such as `worktree-`.

Record the current `HEAD` commit of the main checkout. Then use the first case that applies:

- **`git worktree list` shows the worktree**: use it. If the remote has newer commits, fast-forward the worktree.
- **Only the branch exists**, on this machine or on the remote: run `git worktree add <path> <branch>`. Use a path in the folder where the harness keeps its worktrees (`.claude/worktrees/` in Claude Code).
- **The worktree and the branch do not exist**: make the worktree with the worktree tool of the harness. Let the tool set the location, the branch name and all other values. If the harness has no such tool, run `git worktree add -b <name> ../<repository>.worktrees/<name>`.

A new worktree possibly does not contain the commit that you recorded. If it does not, merge that commit into it. A new worktree contains only the files that git tracks. Install the dependencies. Copy the ignored files that the tests use from the main checkout.

Move the session into the worktree with the same tool. If there is no such tool, use `cd`. You are done when `git rev-parse --show-toplevel` prints the path of the worktree. Do all the subsequent work there.

A cloud session sometimes has an instruction to push only the branch that it started on. Its checkout is not shared, so build there without a worktree. Merge the branch of the issue into the branch of the session. From then on, the branch of the session is the branch of the issue.

## 2. Select the slice

Get the issue from the issue tracker. Read a local outline from the worktree, because earlier runs changed it there. If the issue has a list of slices, your slice is the first slice without a tick. All other issues, such as a bug or an issue with an agent brief, are one slice.

The slices without a tick directly after it join it in a **batch** if they are settled. A slice is **settled** when its behavior is clear and no open question has an effect on it. The batch stops before the first slice that is not settled.

Decide how to build the batch:

- **In parallel**: adjacent slices with the mark `(parallel)`. First, read the code and make sure that they share no module and no part of the domain.
- **In sequence**: all other slices, and each slice that possibly shares a module or a part of the domain.

Ask the user before you start a batch. If the harness has a question dialog, use it (`AskUserQuestion` in Claude Code). Name each slice, tell the user how you will build the batch, and recommend it.

For example: "I can build slices 2, 3 and 4 in this run, each with its own subagent. Slice 2 is first. Then I build slices 3 and 4 in parallel. Do you agree, or do you want only slice 2?" The run contains the slices that the user selects. Build a single slice in this session. The other slices wait for a later run.

Tell the user the title of each selected slice. Record the current `HEAD` commit before the first edit.

## 3. Build

These are the four rules for the build:

1. Call the Skill tool with "nib:tdd" where possible. Test at the seams that the outline gives.
2. Run the type checks and the applicable test files frequently. Run the full test suite one time at the end. If the repository has `docs/testing.md`, it gives the commands.
3. If the build does not agree with a decision in the outline, stop. Ask the user to decide before you continue.
4. Commit your work to the current branch.

A **batch** uses one subagent for each slice, and you control the subagents. Start each subagent with an empty context window. Give it the outline, its slice and the four rules above. When a rule tells it to stop, the subagent sends the conflict to you. Then ask the user to decide.

- **In sequence**: start one subagent at a time, in the worktree of the issue. Do steps 4 and 5 for its slice. Then record the new `HEAD`, and give the next subagent the changed outline. If you changed what a selected slice supplies, ask the user to agree before you build that slice.
- **In parallel**: start the subagents together, each in its own worktree. Make each worktree as step 1 tells you, on a branch that contains the last commit that you recorded. When all subagents are done, merge each branch into the current branch. Then run the full test suite on the result. When the suite passes, remove the worktree of each subagent, and delete its branch with `git branch -d`. A merge conflict means that the slices shared code. Correct a mechanical conflict yourself. Ask the user to decide about all other conflicts.

  The merged slices are one turn in the sequence. Do steps 4 and 5 one time for all of them, and then record the new `HEAD`.

## 4. Do the review

Look at the diff since the last commit that you recorded. The run is **small** when these two conditions are true:

- It changes fewer than 100 lines. Do not count tests and documents.
- It does not touch an access check, a secret or a data migration.

Call the Skill tool with "nib:code-review". Give it the last commit that you recorded as the fixed point. Give it the slice, or all the merged slices, as the specification. If the run is small, tell the skill. Then one reviewer does the two parts of the review.

Correct the problems that the review finds. When the review reports that a behavior has no test, write that test. If this changed the code or a test, run the type checks and the full test suite again. Commit when all of them pass.

## 5. Change the outline

First, prove each acceptance criterion of the slice. The proof is a test that passes, or a check that you do on the system while it operates. For a criterion with the mark `(by hand)`, give the steps to the user and ask for the result. If a criterion has no proof, do not put a tick on the slice. Tell the user which criterion it is.

An outline is a draft, and each slice corrects it. Edit the outline on the issue tracker:

- Put a tick on each slice that you proved.
- When the build answered an open question, move the question to Decisions, with its answer.
- Change the remaining slices to agree with what you learned from the build. You can change their sequence, divide, join, remove or add slices, or change the mark `(parallel)`.
- Give the next slice or batch exact acceptance criteria.

Then update the documents and commit them. Write them as "nib:technical-english" tells you: call the Skill tool with that name one time before you write.

- **Testing**, after each run: call the Skill tool with "nib:testing". Give it the tests and the manual checks that this run added or changed, and the gaps that remain. If `docs/testing.md` does not exist, write it. After a small run, correct the applicable lines of the existing file yourself, without the "nib:testing" skill.
- **Architecture**, when the repository has an architecture diagram or a security diagram: call the Skill tool with "nib:architecture" if the run built a part with the mark "planned". Also call it if the run changed the structure or its security in a different way.
- **User stories**, when the repository has `docs/user-stories.md`: call the Skill tool with "nib:stories" if the run built, changed or tested something that a story describes.

A local outline is a file in the worktree, so commit the changed outline. An issue that is one slice has no outline to change. Put ticks on the acceptance criteria in its body.

**Push** the branch with `git push -u origin <branch>` when the repository has a remote. Also push when a run stops early. The next session is possibly on a different machine, and it finds only the commits that you pushed. Write the name of the branch on a `Branch:` line at the top of the issue. Do not do this if the issue is a file on that branch. If the remote refuses the push, tell the user that the work is only on this machine.

When you built all the slices of the run, tell the user these things:

- What you built, and the branch that contains it.
- Each change that you made to the outline.
- The next slice or batch. The user starts it with `/nib:implement` in a new session.

## 6. Merge the branch

When no slice remains, tell the user that the outline is complete. Ask the user how to merge the branch. The issue closes when its work is merged. Close a local issue in a commit on this branch. Close all other issues as follows:

- **Pull request**: write it with the Skill tool and "nib:pr". Keep the worktree, because you correct review comments there. The first `/nib:implement` after the merge removes the worktree. It also closes the issue if the issue is open and no slice remains.
- **Merge** into the branch that the branch came from. Then close the issue, move the session back to the main checkout and remove the worktree.

To remove a worktree, do these steps:

1. Run `git worktree remove <path>`.
2. Delete its branch. Use `git branch -d` after a merge. Use `git branch -D` after a merged pull request, because `-d` does not recognize its squashed commits.
3. When the remote contains the merge, delete the branch on the remote also.

Git refuses to remove a worktree that has uncommitted work, or that an active session locked. Then keep the worktree and tell the user. If the session of a lock ended, the lock is not valid. Remove it with `git worktree unlock`.
