---
name: report-bug
description: "Optional: find the cause of a bug, record it as an issue, and correct it if it is small."
disable-model-invocation: true
---

# Report a bug

Change what the user saw into an issue that names the **cause**. Then the person who corrects it starts from the answer. Each bug gets an issue, also a bug that you correct immediately.

You must know the issue tracker and the triage labels. If you do not know them, tell the user to run `/nib:setup`.

## 1. Understand the report

You must know four things:

- What the user did.
- What occurred.
- What the user expected.
- Where it occurred (version, environment, data).

First, get them from the report, the code and the logs. Then ask one time for all the facts that are missing.

Then answer two questions before you look for the cause:

- **Is the bug known?** Search the open issues and the closed issues. If an open issue contains it, show that issue. Offer to add the new facts there, and do not make a second issue. A closed issue means that the bug came back. Name the closed issue in the new issue.
- **Is it a bug?** Find what the system promises in `docs/user-stories.md`, `GLOSSARY.md`, the ADRs and the tests. If the system does what was decided, show the user where. Tell them that `/nib:sketch` can change that behavior. If nothing tells what is correct, the user decides.

Two causes without a connection are two bugs. Make an issue for each.

## 2. Find the cause

First, get a **reproduction**. This is one command that fails because of this bug, and that passes when the bug is corrected. A test of an existing test type is best. If that is not possible, use a script or a request. Run it, and make sure that it fails in the way that the user described.

If it must have something that you cannot get (the data of the user, their device, a log), ask for exactly that.

Then go back from the incorrect result to the first location where the result becomes incorrect. Test each possible cause with a run that gives a different result if you are wrong. Then look for the same mistake in other parts of the code.

The cause is **proven** when a change at that one location makes the reproduction pass. Undo the change, and leave the checkout as you found it. Put the reproduction into the issue.

If you cannot reproduce the bug, you must still make the issue. Write what you tried and what is missing.

## 3. Make the issue

Call the Skill tool with "nib:technical-english", and write the issue in that language. Publish it to the issue tracker with the title `Bug: <what goes wrong, as the user sees it>` and two labels:

- `bug`. Make the label if the tracker does not have it.
- One label for the state:
  - `ready-for-agent` when the cause is proven and the correct behavior is known.
  - `needs-info` when something is missing.
  - `needs-triage` when a decision is open.

Do not put passwords, keys or personal data in the issue. A bug that lets a person see or do something without permission is a security problem. If other people can read the tracker, ask the user where to report such a bug before you publish anything.

<bug-template>

## What occurs

What the user did, and the result, with the text of the error. Give the version or the environment if it is important.

## What must occur

The correct behavior, and its source: a user story (US-3), an ADR, or the decision of the user.

## Reproduction

The command and its output, with the full test or script.

## Cause

What goes wrong, in which module, and how you proved it. Name the other locations with the same mistake.

If it is not proven: what you tried, which causes are not possible, and what is missing.

## Acceptance criteria

- [ ] The reproduction passes, and stays as a test
- [ ] <Each related case that must work, or that must continue to work>

## Out of scope

What this correction does not change.

</bug-template>

Some corrections are too large for one new session. Then use `## Slices` in place of the acceptance criteria. Write a numbered checkbox for each slice, `- [ ] **1. <title>**: what works after it`, and give each slice its own criteria.

Commit a local issue, and no other files, on the current branch. `/nib:implement` builds in a worktree, and a worktree contains only committed files.

## 4. Correct it now, or leave it ready

A bug is **small** when all these conditions are true:

- The cause is proven.
- The correction stays in one module.
- The correction does not change an interface, stored data or an earlier decision.
- The reproduction can become a test.

Then do one of these:

- **The bug is small**: tell the user the cause and the correction, in one sentence each. Ask if you must correct it now. If the harness has a question dialog, use it (`AskUserQuestion` in Claude Code). If the user agrees, read `../implement/SKILL.md` from the folder of this skill. Obey it from step 1, with this issue as the reference. Its first test is the reproduction.
- **The bug is not small**: tell the user why. Tell them that `/nib:implement <reference>` builds the correction in a new session. If the issue is not `ready-for-agent`, tell the user what it waits for.

You are done when the user has the reference of the issue and knows what occurs next.
