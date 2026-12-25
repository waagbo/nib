---
name: testing
description: "Keep docs/testing.md true: the test types, how to run them, what they cover and what they leave out. Use when tests, a test type or a manual check are added, changed or removed."
user-invocable: false
---

# Testing

`docs/testing.md` tells a newcomer how this system is tested: which **test types** exist, how to run each, what they cover, what a person checks by hand, and what nobody checks. It describes only what exists today, on one or two screens.

Read it from the code: the test files, the scripts in the manifest, and the CI configuration. When the repository already has a testing document, update that one and keep its form.

Done when every behaviour in the coverage table has a test you found or a manual check in the file, every command has been run, and the change is ready to commit.

## Write the file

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

Omit the picture, a column or a section that has nothing to show.

- **Coverage is behaviour**, in a few words each: "totals, discounts". A percentage is stale after the next commit, so leave it to the coverage tool and list that tool's command.
- **A part** has the name it has in `docs/architecture.md` or `GLOSSARY.md`, one row each.
- **Not covered** is the most useful column. Look for the gaps in each part: failures, limits, two things at once, an outside system that does not answer. A gap left on purpose links to the ADR that says why, when there is one.
- **A manual check** is a procedure someone else can follow and gets the same answer from.

## Draw the test types

Draw `docs/testing/testing.drawio.svg` once there are three test types or more. With fewer, the table says it better.

Call the Skill tool with "nib:diagram" for how to draw. The diagram is a grid that shows what each test type runs for real:

- **A row** per test type, starting with a box for the type.
- **A column** per part, 220 apart, named as in the coverage table. A part is in the same column in every row, and a row leaves the column empty when its tests never reach the part.
- **A fake** is a dashed box with "(fake)" after the name of the part it stands in for.
- **One arrow** per row, from the test type to the first part it reaches, labelled with how the test gets in: "HTTP", "function call". How the parts call each other is in the architecture diagram.
