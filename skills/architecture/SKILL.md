---
name: architecture
description: "Keep docs/architecture.md and its architecture and security diagrams true to the system. Use when a change adds, removes or reconnects a module or an external system. Use also when a change has an effect on who is permitted to do what, how a person proves who they are, or where the system keeps sensitive data or secrets."
user-invocable: false
---

# Architecture

Three files describe the system. Each repository has one set:

- The **architecture diagram**, `docs/architecture/architecture.drawio.svg`: the modules, the external systems, and the data that goes between them.
- The **security diagram**, `docs/architecture/security.drawio.svg`: who gets in, how they prove who they are, and what this protects.
- The **summary**, `docs/architecture.md`: the two diagrams in words, on one screen.

GitHub shows the diagrams, and the user can edit them in draw.io.

Update all the files that the change has an effect on at the same time, so that they always agree. You are done when these conditions are true:

- Each box in the architecture diagram has a line in the summary, with the same name.
- The code that you read enforces each statement about security in these files, or the statement has the mark "planned".
- The files are ready to commit together.

A **planned** part is a part that the user agreed to, but that nobody built. Put "(planned)" in each file that shows it. Thus no file tells the reader that the part is already built. In a diagram, its border or its line is also dashed, and a box has a white fill. When the part is built, remove the mark and use the same style as the built parts. If it replaces a different part, keep the two parts until then.

Use the names in `GLOSSARY.md`. In a new file, first show what exists in the code. Then add the planned parts.

## Write the summary

Call the Skill tool with "nib:technical-english", and write the summary and the diagram labels in that language.

Use this template, with a maximum of 45 lines. If the repository already has an architecture document, update that document and keep its structure.

```markdown
# Architecture

<Two or three sentences: what the system does, and how its parts work together.>

![Architecture](architecture/architecture.drawio.svg)

## Parts

- **<Name>** (`<folder>`): what it does, and the work that only this part does.

## Main flow

1. <The most important path through the system, in three to six steps.>

## Rules

- <A rule that keeps the structure correct, such as "only Checkout writes orders">. See [ADR 0003](adr/0003-<slug>.md).

## Security

![Security](architecture/security.drawio.svg)

- **Access**: <each role, and what only this role can do>.
- **Identity**: <how a person or a system proves who it is, and the part that does the check>.
- **Sensitive data**: <what it is, the parts that contain it, and how the system protects it>.
- **Secrets**: <where the system keeps passwords and keys, and how they get to the parts that use them>.
```

Remove a section, a line or a picture that has no content. The reasons are in the ADRs, so make links to them.

If the code has a security problem, tell the user. Do not write it in these files, because other people can read them.

## Draw the diagrams

Call the Skill tool with "nib:diagram". It tells you how to draw.

### Architecture

- **A box** for each module or external system that a new person must know. It has a name and one short line that tells what it does. Use a maximum of twelve boxes. If there are more, draw one level higher.
- **A cylinder** for each data store.
- **A group** around the parts that run together or that you release together.
- **An arrow** for each dependency. It starts at the part that makes the call. Its label tells what the arrow does or moves, in a maximum of three words.

### Security

Draw this diagram when the system does a check of who a person is, or keeps sensitive data or secrets. Draw from left to right, from the area with the least trust to the area with the most trust:

- **A group** for each trust area. Its name tells what is necessary to get in: "Anyone", "Signed in", "Internal network".
- **A box** for each of these: a role or an external system that comes in, a part that does a check, and a part that a check protects. The short line tells what it can do, which check it does, or what it protects. Use a maximum of twelve boxes. If there are more, draw the parts behind the same check as one box. A check is between the areas that it separates.
- **A cylinder** for each store of sensitive data or secrets. It tells what is in the store and how the system protects it: "Addresses, encrypted".
- **An arrow** for each step of an authentication flow. Its label has the step number and what the arrow moves: "1 password", "2 session cookie". If there is more than one flow, give each flow a letter: "A1", "B1".
- **An arrow** for each other way in from an area with less trust. Its label is the proof: "API key". Use "no login" if anyone can send data.
- **An arrow** between each store and the parts that use it. Its label tells what the arrow moves: "saves order", "signing key".
