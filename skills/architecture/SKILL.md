---
name: architecture
description: "Keep docs/architecture.md and its architecture and security diagrams true to the system. Use when a change adds, removes or reconnects a module or an outside system, or changes who may do what, how they prove who they are, where sensitive data or secrets are kept, or which actions are recorded for an audit."
user-invocable: false
---

# Architecture

Three files describe the system, one set per repository:

- The **architecture diagram**, `docs/architecture/architecture.drawio.svg`: the modules, the outside systems they talk to, and what passes between them.
- The **security diagram**, `docs/architecture/security.drawio.svg`: who gets in, how they prove who they are, and what that protects.
- The **summary**, `docs/architecture.md`: both in words, on one screen.

GitHub shows the diagrams, and the user can edit them in draw.io.

Update every file the change touches in the same pass, so they always agree. Done when every box in the architecture diagram has its line in the summary, under the same name, everything the summary and the security diagram say about security is enforced by code you read or marked planned, and the files are ready to commit together.

A **planned** part is agreed but not built. Mark it "(planned)" in every file that shows it, so none claims something that does not exist. In a diagram its border or line is also dashed, and a box has a white fill. Once it is built, remove the mark and give it the look of its built neighbours. When it replaces something, keep both until then.

Take every name from `GLOSSARY.md`. A new file shows what exists, read from the code, before anything planned.

## Write the summary

Call the Skill tool with "nib:technical-english", and write the summary and the diagram labels in that language.

Use this template, and stay under 45 lines. When the repository already has an architecture document, update that one and keep its form.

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

## Security

![Security](architecture/security.drawio.svg)

- **Access**: <each role, and what only it can do>.
- **Identity**: <how a person or a system proves who it is, and the part that checks it>.
- **Sensitive data**: <what it is, the parts that hold it, and how it is protected>.
- **Secrets**: <where passwords and keys are kept, and how they reach the parts that use them>.
- **Audit rules**: <which actions must be recorded, such as a login, a new role or a deletion, and how long the records are kept>.
- **Audit log**: <the part that keeps the record of who did what and when, what each entry holds, who can read it, and what stops anyone from changing it>.
- **Traceability**: <how to get from a change in the data to the person or system that made it, through every part it passed>.
```

Omit a section, a line or a picture that has nothing to show. Reasons belong in the ADRs, so link to them.

The three audit lines are the exception: every security section has them, and an older one gets them the next time you update it. Where the system has nothing, write "none" and tell the user, so a reader knows it was checked.

When the code leaves a security hole, tell the user and keep it out of these files, because others may read them.

## Draw the diagrams

Call the Skill tool with "nib:diagram" for how to draw.

### Architecture

- **A box** for each module or outside system a newcomer needs to find their way, with its name and one short line on what it does. Twelve boxes at most: past that, draw one level higher.
- **A cylinder** for each data store.
- **A group** around what runs or ships together.
- **An arrow** for each dependency, from the caller, labelled with what it does or carries in three words or fewer.

### Security

Draw it once the system checks who someone is, or keeps sensitive data or secrets. From left to right, from the least trusted to the most:

- **A group** for each trust zone, named after what it takes to get in: "Anyone", "Signed in", "Internal network".
- **A box** for each role or outside system that comes in, each part that checks them, and each part a check guards. Its short line says what it may do, checks or protects. Twelve boxes at most: past that, draw the parts behind the same check as one box. A check stands between the zones it separates.
- **A cylinder** for each store of sensitive data or secrets, and for the audit log, with what it holds and how that is protected: "Addresses, encrypted", "Audit log, add only".
- **An arrow** for each step of an auth flow, labelled with its number and what it carries: "1 password", "2 session cookie". With more than one flow, each gets a letter: "A1", "B1".
- **An arrow** for each other way in from a less trusted zone, labelled with its proof: "API key", or "no login" where anyone may send input.
- **An arrow** between each store and the parts that use it, labelled with what it carries: "saves order", "signing key".
