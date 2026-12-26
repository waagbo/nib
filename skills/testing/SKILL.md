---
name: testing
description: "Keep docs/testing.md true: the test types, the tools that run them, the behavior that they test and the behavior that they do not test. Use when a change adds, changes or removes tests, a test type, a manual check, or the way to run the tests."
user-invocable: false
---

# Testing

`docs/testing.md` tells a new person how to test this system. It shows which **test types** exist, how to run each type, and which behavior each type tests. It also shows what a person tests by hand, and what nobody tests. It describes only what exists today, on one or two screens.

Get the facts from the code: the test files, the scripts in the manifest, and the CI configuration. If the repository already has a testing document, update that document and keep its structure.

You are done when these conditions are true:

- Each behavior in the coverage table has a test that you found, or a manual check in the file.
- You ran each command.
- The change is ready to commit.

## Write the file

Call the Skill tool with "nib:technical-english", and write the file and the diagram labels in that language.

```markdown
# Testing

<One or two sentences: the command to run before a merge, and what must pass.>

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Finds | Not real |
| ---- | ------- | ---- | ----- | -------- |
| <Type> | `<command>` | <on each push, before a release, by hand> | <the mistakes that only this type finds> | <the parts that are not real, or "nothing"> |

## Coverage

| Part | <Type> | <Type> | By hand | Not tested |
| ---- | ------ | ------ | ------- | ---------- |
| <Part> | <behavior> | <behavior> | <behavior> | <known gaps> |

## Manual checks

### <The behavior to examine>

When: <the change or the release that makes this check necessary>

1. <Step>
2. <What the person must see if the check passes>
```

Remove the picture, a column or a section that has no content.

- **Coverage is behavior**, in a few words: "totals, discounts". Do not write a percentage, because it is incorrect after the next commit. Give the command of the coverage tool.
- **A part** has the same name as in `docs/architecture.md` or `GLOSSARY.md`. Use one row for each part.
- **Not tested** is the most useful column. Look for the gaps in each part: failures, limits, two actions at the same time, an external system that does not answer. If a gap is there on purpose and an ADR gives the reason, make a link to that ADR.
- **A manual check** is a procedure that a different person can do with the same result.

## Draw the process

Draw `docs/testing/testing.drawio.svg` when there are three or more test types. If there are fewer, the table is sufficient.

The diagram shows what starts the tests, which tool runs them, and what they run against. The tables describe what the tests examine. Thus the diagram does not name a test or its coverage.

Call the Skill tool with "nib:diagram". It tells you how to draw. Draw from left to right:

- **What starts the tests**: a box for each thing that starts tests, such as the CI service, a git hook or a schedule. It tells when this occurs. Draw a box for a person only if nothing else starts that test type.
- **A group for each test type**, one below the other, around the process that runs it:
  1. A box for the tool that runs the tests, with its command.
  2. A box or a cylinder for each thing that the tests run against. It tells where that thing runs: "In its own process", "In Docker". The label of the arrow tells how the tool connects to it: "calls", "HTTP", "clicks".
- **An arrow** from each thing that starts tests to the tool in each group that it starts. The first arrow is straight. The arrows to lower groups start at the bottom of the box.
