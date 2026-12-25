---
name: architecture
description: "Keep docs/architecture.md and its diagram true to the system. Use when a change adds, removes or reconnects a module or an outside system."
user-invocable: false
---

# Architecture

Two files describe the structure of the system, one pair per repository:

- The **diagram**, `docs/architecture/architecture.drawio.svg`: the modules, the outside systems they talk to, and what passes between them. GitHub shows it, and the user can edit it in draw.io.
- The **summary**, `docs/architecture.md`: the same structure in words, on one screen.

Update both in the same pass, so they always agree. Done when every box has its line in the summary, under the same name, and both are ready to commit together.

A **planned** part is agreed but not built. Mark it "(planned)" in both files, so neither claims something that does not exist. In the diagram its border or line is also dashed, and a box has a white fill. Once it is built, remove the mark and give it the look of its built neighbours.

Take every name from `GLOSSARY.md`. A new pair shows the structure that exists, read from the code, before anything planned.

## Write the summary

Use this template, and stay under 40 lines. When the repository already has an architecture document, update that one and keep its form.

```markdown
# Architecture

<Two or three sentences: what the system does, and how its parts work together.>

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **<Name>** (`<folder>`): what it does and what it alone is responsible for.

## Main flow

1. <The most important path through the system, in three to six steps.>

## Rules

- <A constraint that keeps the structure intact, such as "only Checkout writes orders">. See [ADR 0003](adr/0003-<slug>.md).
```

Omit a section that has nothing to say. Reasons belong in the ADRs, so link to them.

## Draw the diagram

Call the Skill tool with "nib:diagram" for how to draw. The diagram shows:

- **A box** for each module or outside system a newcomer needs to find their way, with its name and one short line on what it does. Twelve boxes at most: past that, draw one level higher.
- **A cylinder** for each data store.
- **A group** around what runs or ships together.
- **An arrow** for each dependency, from the caller, labelled with what it does or carries in three words or fewer.
