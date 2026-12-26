---
name: prototype
description: Build a temporary prototype that answers a design question. Use when the user wants to try a state model or logic in real cases before the build. Use also when the user wants to compare designs for a user interface.
user-invocable: false
---

# Prototype

A prototype is **temporary code that answers a question**. The question decides its shape.

## Select a branch

Find which question the prototype must answer. Use the prompt of the user and the code around it, or ask the user if they are there:

- **"Does this logic or state model work in real cases?"** → [LOGIC.md](LOGIC.md). Build one HTML file that you can share. It has buttons for free use, and tabs with guided examples. It moves the state machine through cases that are difficult to think about on paper. A person who is not a developer can use it.
- **"What can this look like?"** → [UI.md](UI.md). Make some very different variants of the user interface on one route. The user selects a variant with a URL parameter and a bar at the bottom of the page.

The two branches give very different results. If you select the incorrect branch, the full prototype is waste. If the question is not clear and the user does not answer, select the branch that agrees with the code. For a backend module, use the logic branch. For a page or a component, use the UI branch. Write this assumption at the top of the prototype.

## Rules for the two branches

1. **It is temporary from the first day, and it tells the reader so.** Put the prototype adjacent to the module or the page that it is for, so that the context is clear. Give it a name that shows that it is a prototype. For temporary UI routes, obey the routing convention of the project. Do not make a new structure at the top level.
2. **It is easy to run.** A UI prototype starts with one command of the project: `pnpm <name>`, `python <path>`, `bun <path>`. A logic demo is one HTML file that the user opens with a double click.
3. **It does not store data.** The state is in memory. To store data is what the prototype _examines_, and it must not depend on it. If the question is about a database, use a temporary database or a local file. Give it a clear name: "PROTOTYPE, wipe me".
4. **It is not polished.** Write no tests and no abstractions. Handle only the errors that prevent a _run_. The purpose is to learn quickly.
5. **It shows the state.** After each action (logic) or each change of variant (UI), show the full related state. Then the user sees what changed.
6. **Record it when it is done.** Put each decision that the prototype proved into the real code. Then keep the prototype as a **primary source**. Commit it to a temporary branch, not to main, and put a pointer to that branch on the issue. Record also the answer, with its question, in the issue or in a commit. The main branch contains only the proven decision.
