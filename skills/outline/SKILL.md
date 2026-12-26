---
name: outline
description: "Step 2: publish the specification and its slices as one issue."
disable-model-invocation: true
---

# Outline

Write one **outline** from the conversation and from your knowledge of the code. The outline is a short specification and the **slices** that build it, in one issue. Get the decisions from the conversation, and do not ask again. Put each question without an answer in the section Open questions.

You must know the issue tracker and the triage labels. If you do not know them, tell the user to run `/nib:setup`.

## Process

### 1. Examine the code

If you did not read the code before, read it now to learn its current condition. Use the words of the glossary in all parts of the outline. Obey the ADRs for the area that you change.

Look for a change to the current code that makes the build easier: "make the change easy, then make the easy change." This work is a **prefactor**.

### 2. Select the seams

Decide at which seams you will test the feature. Use an existing seam if possible, and use the highest seam. If a new seam is necessary, propose it at the highest point possible. Use as few seams as possible. One seam is best.

Give each seam its **test type**. If the repository has `docs/testing.md`, get the test type from there. A test type that the repository does not have is a separate decision. Propose it, and tell the user which mistakes only this type finds.

### 3. Add the plan to the documents

- **Architecture**: call the Skill tool with "nib:architecture", and add the change with the mark **planned**. Do this in these cases:
  - The feature adds, removes or reconnects a module or an external system.
  - The feature changes who is permitted to do what, or how a person proves who they are.
  - The feature changes where the system keeps sensitive data or secrets.

  If the feature agrees with the current structure and its security, do not change these files.
- **User stories**, when the repository has `docs/user-stories.md` and the feature changes what a user can do: call the Skill tool with "nib:stories". Add the stories that the feature supplies, or change the stories that it has an effect on. The new criteria are not built.

### 4. Divide the work into slices

Divide the work into **tracer-bullet** slices, in the sequence in which you will build them:

- Each slice is a narrow but COMPLETE path through all layers (schema, API, user interface, tests). It is vertical. It is never one horizontal layer.
- You can show or test a completed slice independently.
- Each slice is small enough for one new context window.
- A prefactor is first. The next slice is the thinnest path through the feature from end to end. Each later slice makes that path wider.

Put the mark `(parallel)` on a slice when these two conditions are true:

- The slice does not use the result of the adjacent slices.
- The slice shares no module and no part of the domain with them.

`/nib:implement` can build more than one slice in a run, with one subagent for each slice. It builds parallel slices together, and the other slices in sequence.

The outline is a draft. `/nib:implement` changes the remaining slices after each completed slice. Give the first slices exact acceptance criteria. For a later slice, it is sufficient to show the direction of the path. If only a person can do the check for a criterion, put `(by hand)` at the end of that criterion.

A **wide refactor** is one mechanical change that has an effect on all the code, such as a new name for a column. You cannot merge it as one vertical slice with tests that pass. Use the sequence expand–contract:

1. One slice adds the new form adjacent to the old form.
2. More slices move the callers to the new form, in batches. The number of callers sets the size of a batch.
3. One slice deletes the old form.

### 5. Ask the user

Show the seams with their test types. Show the slices as a numbered list: the title, what each slice supplies, and if it is parallel. Show each diagram that step 3 changed. If the harness cannot show it, give its path. If step 3 added or changed user stories, show them also.

Ask these questions:

- Are the seams correct?
- Does the architecture diagram show the correct structure?
- Does the security diagram let in the correct people, and no other person?
- Do the user stories tell what the user will get?
- Is the size of the slices correct? Must you join or divide a slice?
- Are the slices with the mark `(parallel)` fully independent?
- Is the first slice the thinnest path that has value?

Change the outline and ask again until the user agrees.

### 6. Publish

Call the Skill tool with "nib:technical-english". Then write the outline in that language, from the template below. Publish it to the issue tracker as one issue with the title `Feature: <feature>`. Add the triage label `ready-for-agent`.

Then commit the documents that this session wrote, and no other files. These are the glossary, the ADRs, the two diagrams and their summary, the user stories and a local outline. Commit them on the branch of the feature, where `/nib:implement` continues:

1. Make the branch with `git switch -c <name>`. Give it the name of the issue: `42-dark-mode`, or the folder name of a local issue. If a cloud session must push only the branch that it started on, stay on that branch.
2. Commit. If the repository has a remote, push with `git push -u origin <name>`.
3. Go back with `git switch -`, also when the push failed. Then the branch of the user has not changed.
4. Write the name of the branch on a `Branch:` line at the top of the issue. Do not do this if the issue is a file on that branch.

If the session wrote no documents, do not make a branch.

Tell the user which branch contains the documents. Tell the user that the documents go to the main branch together with the feature. `/nib:implement <reference>` builds the first slice. It finds that branch itself, so the user does not change branches.

<outline-template>

## Problem

The problem of the user, from the point of view of the user.

## Solution

The solution, from the point of view of the user. If the repository has user stories, name the stories that the solution supplies, such as US-3.

## Decisions

The decisions that control the build:

- The modules that you will build or change, and their interfaces.
- The decisions about architecture, the schema changes and the API contracts.
- The seams for the tests. Give each seam its test type, and an example of such a test in the code.

If step 3 changed `docs/architecture.md`, refer to it.

Do not include file paths or code, because they quickly become incorrect. There is one exception: a short piece of code that gives a decision more accurately than words (a schema, a state machine, a type). Keep only the part that contains the decision.

## Out of scope

What this outline does not include, on purpose.

## Open questions

Each open question, with the slice that will answer it. If there are no open questions, remove this section.

## Slices

- [ ] **1. <Slice title>**: the behavior from end to end that this slice supplies, from the point of view of the user.
  - Acceptance criterion 1
  - Acceptance criterion 2
- [ ] **2. <Slice title>** (parallel): the behavior from end to end that this slice supplies.
  - Acceptance criterion 1
- [ ] **3. <Slice title>** (parallel): the behavior from end to end that this slice supplies.
  - Acceptance criterion 1

</outline-template>
