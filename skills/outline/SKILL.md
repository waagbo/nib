---
name: outline
description: "Step 2: publish the specification and its slices as one issue."
disable-model-invocation: true
---

# Outline

Synthesize the conversation and your understanding of the codebase into one **outline**: a short specification plus the **slices** that build it, published as a single issue. This is synthesis: write from what the conversation already settled, and list whatever it left unsettled under Open questions.

The issue tracker and triage label vocabulary should have been provided to you. If not, tell the user to run `/nib:setup`.

## Process

### 1. Explore

Explore the repository to understand the current state of the code, if you haven't already. Use the project's domain glossary vocabulary throughout the outline, and respect any ADRs in the area you're touching.

Look for prefactoring that makes the build easier: "make the change easy, then make the easy change."

### 2. Pick the seams

Sketch the seams at which the feature will be tested. Prefer existing seams to new ones, and the highest seam possible. Where a new seam is needed, propose it at the highest point you can. The fewer seams the better; the ideal number is one.

Give each seam its **test type**, from `docs/testing.md` when the repository has it. A test type the repository lacks is a decision of its own: propose it with what it catches that the others miss.

### 3. Add the plan to the documents

- **Architecture**, when the feature adds, removes or reconnects a module or an outside system, or changes who may do what, how they prove who they are, or where sensitive data or secrets are kept: call the Skill tool with "nib:architecture" and add the change as **planned**. A feature that fits the structure and its security as they stand changes none of its files.
- **User stories**, when the repository has `docs/user-stories.md` and the feature changes what a user can do: call the Skill tool with "nib:stories" and add the stories it delivers, or change the ones it touches. Their new criteria are not built yet.

### 4. Cut the slices

Break the work into **tracer-bullet** slices, in build order:

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, UI, tests): vertical, never a horizontal cut of one layer.
- A finished slice is demoable or verifiable on its own.
- Each slice fits in a single fresh context window.
- Prefactoring comes first. The slice after it is the thinnest end-to-end path through the feature; every later slice widens that path.

Mark a slice `(parallel)` when it builds on none of the slices beside it and shares no module and no part of the domain with them. `/nib:implement` offers to build several slices in one run, one subagent each: parallel slices together, the rest in order.

The outline is a draft: `/nib:implement` rewrites the remaining slices after each one lands. Give the first slices exact acceptance criteria; a later slice needs only enough to show where the path goes. End a criterion that only a person can check with `(by hand)`.

Exact criteria also cover what goes wrong, for the two kinds of work where it is easily forgotten:

- **A connection**: anything the code reaches outside its own process, such as a network request, a database, a queue, a device or another service. Say what happens when the other side is down at the start, drops out halfway, is slow or never answers, or answers with an error. In every case the system keeps running, loses and half-writes nothing, tells whoever is waiting, and works again by itself once the other side is back.
- **A screen**: say what it shows while it loads, when there is nothing to show, and when a request fails. Text the user has not saved survives a failure, and the screen asks before something that cannot be undone. A deletion waits for the changes that are still being saved, so it takes nothing along that the screen shows as safe.

A **wide refactor** (one mechanical change, such as renaming a column, whose blast radius fans across the whole codebase) cannot land green as a vertical slice. Sequence it as expand–contract: a slice that adds the new form beside the old, slices that migrate the call sites in batches sized by blast radius, then a slice that deletes the old form.

### 5. Check with the user

Check the plan yourself first, against the conversation and the code:

- The seams are the fewest and highest that prove the feature.
- The architecture diagram shows the agreed structure.
- The security diagram lets the right people in, and nobody else.
- The user stories say what the user will get.
- No slice is too coarse or too fine, and none should be merged or split.
- The slices marked parallel are truly independent of each other.
- The first slice is the thinnest path worth building.
- Every part of the plan serves something the user asked for, or a criterion from step 4. The rest comes out. A limit on how much people may do is there because the user agreed to that limit in answer to a question.

Then present the plan in one message that ends your turn: the seams with their test types, and the slices (title, what each delivers, parallel or not) as a numbered list. Show each diagram step 3 changed, or give its path where the harness can't show it. When the security changed, say in a line who gets in and what only some of them may do. When step 3 added or changed user stories, show those too. Name every decision the conversation did not cover and you made yourself.

Ask one question: does the user approve the plan, or what should change? A check you could not settle becomes a question of its own beside it, with your recommended answer.

Iterate until the user approves.

### 6. Publish

Write the outline from the template below and publish it to the issue tracker as one issue titled `Feature: <feature>`. Apply the `ready-for-agent` triage label.

Then commit the documents this session wrote (glossary, ADRs, the architecture and security diagrams and their summary, user stories, a local outline) and nothing else, on the feature's own branch, where `/nib:implement` continues:

1. Create the branch with `git switch -c <name>`, named after the issue: `42-dark-mode`, or the folder of a local one. A cloud session told to push only the branch it started on stays on that branch.
2. Commit, and push with `git push -u origin <name>` when the repository has a remote.
3. Return with `git switch -`, also when the push failed. The user's branch is then as it was before.
4. Name the branch on a `Branch:` line at the top of the issue, unless the issue is a file on that branch.

A session that wrote no documents makes no branch.

Tell the user which branch holds the documents, and that they reach the main branch together with the feature. `/nib:implement <reference>` builds the first slice: it finds that branch by itself, so the user stays on their own.

<outline-template>

## Problem

The problem the user is facing, from the user's perspective.

## Solution

The solution to the problem, from the user's perspective. Name the user stories it delivers, such as US-3, when the repository keeps them.

## Decisions

The decisions that shape the build: the modules built or changed and their interfaces, architectural choices, schema changes, API contracts, and the seams the tests go through, each with its test type and prior art in the codebase for tests of that kind. Point to `docs/architecture.md` when step 3 changed it.

Leave out file paths and code snippets: they go stale fast. The exception is a snippet that encodes a decision more precisely than prose can (a schema, a state machine, a type shape), trimmed to the decision-rich part.

## Out of scope

What this outline deliberately leaves out.

## Open questions

Each question still open, with the slice expected to answer it. Omit the section when there are none.

## Slices

- [ ] **1. <Slice title>**: the end-to-end behaviour this slice makes work, from the user's perspective.
  - Acceptance criterion 1
  - Acceptance criterion 2
- [ ] **2. <Slice title>** (parallel): the end-to-end behaviour this slice makes work.
  - Acceptance criterion 1
- [ ] **3. <Slice title>** (parallel): the end-to-end behaviour this slice makes work.
  - Acceptance criterion 1

</outline-template>
