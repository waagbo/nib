---
name: testing
description: "Keep docs/testing.md true: the test types, what runs them, what they cover and what they leave out. Use when tests, a test type, a manual check or the way tests are run is added, changed or removed."
user-invocable: false
---

# Testing

`docs/testing.md` tells a newcomer how this system is tested: which **test types** exist, how to run each, what they cover, what a person checks by hand, and what nobody checks. It describes only what exists today, on one or two screens.

Read it from the code: the test files, the scripts in the manifest, and the CI configuration. When the repository already has a testing document, update that one and keep its form.

Done when every behaviour in the coverage table has a test you found or a manual check in the file, every test type is in the diagram, every command has been run, and the change is ready to commit.

## Write the file

Call the Skill tool with "nib:technical-english", and write the file and the diagram labels in that language.

```markdown
# Testing

<One or two sentences: the command to run before a merge, and what has to pass.>

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| <Type> | `<command>` | <on every push, before a release, by hand> | <the mistakes only this type finds> | <what is not real, or "nothing"> |

## Coverage

| Part | <Type> | <Type> | By hand | Not covered |
| ---- | ------ | ------ | ------- | ----------- |
| <Part> | <behaviours> | <behaviours> | <behaviours> | <known gaps> |

## Manual checks

### <What is checked>

When: <the change or the release that calls for it>

1. <Step>
2. <What the person must see for it to pass>
```

Omit a column or a section that has nothing to show.

- **Coverage is behaviour**, in a few words each: "totals, discounts". A percentage is stale after the next commit, so leave it to the coverage tool and list that tool's command.
- **A part** has the name it has in `docs/architecture.md` or `GLOSSARY.md`, one row each.
- **Not covered** is the most useful column. Look for the gaps in each part: failures, limits, two things at once, an outside system that does not answer. A gap left on purpose links to the ADR that says why, when there is one.
- **A manual check** is a procedure someone else can follow and gets the same answer from.

## Draw the process

Draw `docs/testing/testing.drawio.svg` from the first test type on: one is enough. When an existing `docs/testing.md` has no diagram, add it.

The diagram shows the machinery: what starts the tests, which tool runs them, and what they run against. What the tests check is described in the tables, so the diagram names no test and no coverage.

Call the Skill tool with "nib:diagram" for how to draw. From left to right:

- **What starts them**: a box for each thing that sets tests off, such as the CI service, a git hook or a schedule, with when it does. A person gets a box only for a type that nothing else starts.
- **A group per test type**, one below the other, around the process that runs it:
  1. A box for the tool that runs the tests, with its command.
  2. A box or cylinder for each thing they run against, with where it runs: "Started as its own process", "In Docker". The arrow to it says how the tool reaches it: "calls", "HTTP", "clicks".
- **An arrow** from what starts the tests to the tool in each group it starts. The first one runs straight, and those to lower groups leave from the bottom of the box.
