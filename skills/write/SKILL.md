---
name: write
description: "Flow step 3: build the next slice of an outline (or one triaged issue) test-first, review it, commit it, and fold what it taught back into the outline."
disable-model-invocation: true
---

Build one **slice** per run.

The issue tracker should have been provided to you. If not, tell the user to run `/nib:init`.

## 1. Pick the slice

Fetch the issue the user references from the issue tracker; if the reference is ambiguous, ask. An outline's slice is its first unticked one. Any other issue, such as a triaged one carrying an agent brief, is itself the slice.

State the slice's title, and note the current `HEAD` commit before the first edit.

## 2. Build

Call the Skill tool with "nib:tdd" where possible, at the seams the outline agreed.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

When the build contradicts one of the outline's decisions, stop and put the contradiction to the user before building around it.

Commit your work to the current branch.

## 3. Review

Call the Skill tool with "nib:code-review", giving it the commit noted in step 1 as the fixed point and the slice as the spec. Fix what it finds and commit again.

## 4. Fold back

An outline is a draft that each slice corrects. Edit it on the issue tracker:

- Tick the slice.
- Move each open question this slice answered into Decisions, with its answer.
- Rewrite the remaining slices to fit what the build taught (reorder, split, merge, drop, add), and give the next one exact acceptance criteria.

An issue that was itself the slice has nothing to fold back.

Report the slice built, every change made to the outline, and the next slice, which the user starts with `/nib:write` in a fresh session. When no slice remains, say the outline is complete.
