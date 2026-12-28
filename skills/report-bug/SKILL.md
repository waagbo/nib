---
name: report-bug
description: "Optional: track down a bug, file it as an issue, and fix it if it is small."
disable-model-invocation: true
---

# Report a bug

Turn what the user saw into an issue that names the **cause**, so whoever fixes it starts from the answer. Every bug gets its issue, also one that is fixed right away.

The issue tracker and triage label vocabulary should have been provided to you. If not, tell the user to run `/nib:setup` in the same session.

## 1. Understand the report

You need four things: what the user did, what happened, what they expected, and where (version, environment, data). Take them from the report, the code and the logs first. Ask only for what is still missing, in one round.

Then settle two questions before you go looking:

- **Is it known?** Search the open and closed issues. When an open one covers it, show it and offer to add what is new there, in place of a second issue. A closed one means the bug came back: name it in the new issue.
- **Is it a bug?** Find what the system promises: the user stories (`Story:` issues on a tracker outside the repository, or `docs/user-stories.md`), `GLOSSARY.md`, the ADRs, the tests. When it does what was decided, show the user where, and point to `/nib:sketch` in a new fresh session if they want it to work differently. When nothing says what is right, the user decides.

Two unrelated causes are two bugs: file each on its own.

## 2. Find the cause

Get a **reproduction** first: one command that fails because of this bug, and will pass once it is fixed. Prefer a test of a type the repository already has; otherwise a script or a request. Run it, and see it fail the way the user described. When it takes something you cannot reach (their data, their device, a log), ask for exactly that.

From there, follow the wrong result back to the place where it first goes wrong. Check each guess with a run that would come out differently if the guess were wrong. Then look for the same mistake elsewhere in the code.

The cause is **proven** when changing that one place makes the reproduction pass. Undo the change, and leave the checkout as you found it: the reproduction goes into the issue.

A bug you cannot reproduce is still filed, with what you tried and what is missing.

## 3. File the issue

Publish it to the issue tracker, titled `Bug: <what goes wrong, as the user sees it>`, with two labels:

- `bug`. Create the label when the tracker lacks it.
- `ready-for-agent` when the cause is proven and what is right is settled, `needs-info` when something is missing, `needs-triage` when a decision is open.

Keep passwords, keys and personal data out of it. A bug that lets someone see or do what they should not is a security hole: when others can read the tracker, ask the user where to report it before you publish anything.

<bug-template>

## What happens

What the user did and what they got, with the error text. The version or environment, when it matters.

## What should happen

The right behaviour, and what says so: a user story (#41 or US-3), an ADR, or the user's decision.

## Reproduction

The command and its output, with the test or script in full.

## Cause

What goes wrong, in which module, and how it was proven. Other places with the same mistake.

When it is not proven: what was tried, what was ruled out, and what is missing.

## Acceptance criteria

- [ ] The reproduction passes, and stays as a test
- [ ] <Each related case that must work, or must keep working>

## Out of scope

What this fix leaves alone.

</bug-template>

A fix too big for one fresh session gets `## Slices` in place of the acceptance criteria: a numbered checkbox per slice, `- [ ] **1. <title>**: what works after it`, each with its own criteria.

Commit a local issue and nothing else, on the current branch: `/nib:implement` builds in a worktree, which holds only what is committed.

## 4. Fix it now, or leave it ready

A bug is **small** when all of this holds: the cause is proven, the fix stays inside one module, it changes no interface, no stored data and no earlier decision, and the reproduction can become a test.

- **Small**: tell the user the cause and the fix in a sentence each, and ask whether to fix it now, through the harness's question dialog when it has one (`AskUserQuestion` in Claude Code). On a yes, read `../implement/SKILL.md` from this skill's folder and follow it from step 1, with this issue as the reference. Its first test is the reproduction.
- **Anything else**: say what makes it bigger.

Give the user the issue's reference. When it is not `ready-for-agent`, say what it is waiting for. When it is, and its fix was not built here, end with this line:

> Next step: Run `/nib:implement <reference>` in a new fresh session.
