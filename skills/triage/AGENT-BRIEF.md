# How to write an agent brief

An agent brief is a structured comment on a GitHub issue or PR. You write it when the issue changes to `ready-for-agent`. It is the specification for an agent that works without the user. The first text and the discussion are context. The agent brief is the contract.

The brief tells **what the agent must do**. For an issue, the agent builds the full change. For a PR, the agent completes the work _on the existing diff_: it closes gaps and makes the changes that the review comments ask for. The principles are the same. The PR example below shows the difference.

Call the Skill tool with "nib:technical-english", and write the brief in that language.

## Principles

### A brief must stay correct

The issue can wait in `ready-for-agent` for days or weeks. During this time the code changes. Write the brief so that it stays useful after files get new names, move or change.

- **Do** describe interfaces, types and contracts for behavior.
- **Do** name the types, function signatures or config shapes that the agent must find or change.
- **Do not** refer to file paths, because they become incorrect.
- **Do not** refer to line numbers.
- **Do not** assume that the structure of the code stays the same.

### Behavior, not procedure

Describe **what** the system must do, not **how** to build it. The agent reads the code itself and makes its own decisions about the implementation.

- **Good:** "The type `SkillConfig` accepts an optional field `schedule` of type `CronExpression`."
- **Bad:** "Open src/types/skill.ts and add a schedule field on line 42."
- **Good:** "When a user runs `/triage` with no arguments, they see a summary of the issues that must have attention."
- **Bad:** "Add a switch statement in the main handler function."

### Complete acceptance criteria

The agent must know when it is done. Each agent brief must have acceptance criteria that a test can prove. It must be possible to examine each criterion independently.

- **Good:** "`gh issue list --label needs-triage` returns the issues that got their first category."
- **Bad:** "Triage works correctly."

### Clear limits for the scope

Tell what is out of scope. Then the agent does not do too much, and does not make assumptions about related features.

## Template

```markdown
## Agent Brief

**Category:** bug / enhancement
**Summary:** one line that tells what must change

**Current behavior:**
What occurs now. For a bug, this is the incorrect behavior.
For an enhancement, this is the condition that the feature starts from.

**Desired behavior:**
What must occur when the work of the agent is complete.
Be specific about unusual cases and errors.

**Key interfaces:**
- `TypeName`: what must change, and why
- `functionName()` return type: what it returns now, and what it must return
- Config shape: the new configuration options that are necessary

**Acceptance criteria:**
- [ ] Specific criterion 1 that a test can prove
- [ ] Specific criterion 2 that a test can prove
- [ ] Specific criterion 3 that a test can prove

**Out of scope:**
- A thing that must NOT change in this issue
- A related feature that is a separate task
```

## Examples

### Good agent brief (bug)

```markdown
## Agent Brief

**Category:** bug
**Summary:** The description of a skill is cut in the middle of a word

**Current behavior:**
When the description of a skill has more than 1024 characters, the system cuts
it at exactly 1024 characters. It does not look at the limits of words. Thus a
description can stop in the middle of a word ("Use when the user wants to confi").

**Desired behavior:**
The system cuts the description at the last space before 1024 characters.
It adds "..." to show that the text is not complete.

**Key interfaces:**
- The field `description` of the type `SkillMetadata`: the type does not
  change, but the logic that fills the field must look at the limits of words
- Each function that reads the frontmatter of SKILL.md and gets the description

**Acceptance criteria:**
- [ ] A description with fewer than 1024 characters does not change
- [ ] A longer description stops at the last space before 1024 characters
- [ ] A description that was cut has "..." at the end
- [ ] The total length with "..." is a maximum of 1024 characters

**Out of scope:**
- A change of the limit of 1024 characters
- Descriptions with more than one line
```

### Good agent brief (enhancement)

```markdown
## Agent Brief

**Category:** enhancement
**Summary:** Record refused feature requests in a folder `.out-of-scope/`

**Current behavior:**
When a maintainer refuses a feature request, the issue is closed with the label
`wontfix` and a comment. There is no permanent record of the decision or its
reason. For a similar request, the maintainer must find the old discussion.

**Desired behavior:**
A file `.out-of-scope/<concept>.md` records each refused feature request. It
contains the decision, the reason, and links to all the issues that asked for
the feature. Triage compares each new issue with these files.

**Key interfaces:**
- The format of a file in `.out-of-scope/`: a heading `# Concept Name`, a line
  `**Decision:**`, a line `**Reason:**`, and a list `**Prior requests:**` with
  links to the issues
- The triage procedure reads all `.out-of-scope/*.md` files at the start, and
  compares new issues with them by concept

**Acceptance criteria:**
- [ ] When a feature is closed as `wontfix`, a file in `.out-of-scope/` is made
      or updated
- [ ] The file contains the decision, the reason and a link to the closed issue
- [ ] If a file for the concept exists, the new issue is added to its list
      "Prior requests", and there is no second file
- [ ] If a new issue is similar to a refused request, triage shows the file

**Out of scope:**
- An automatic decision that two requests are the same (a person decides)
- To open refused features again
- Bug reports (only refused enhancements go to `.out-of-scope/`)
```

### Good agent brief (PR)

For a PR, "Current behavior" describes the condition of the diff. The brief tells the agent to complete or correct the diff, and not to start from the beginning.

```markdown
## Agent Brief

**Category:** enhancement
**Summary:** Complete the output flag `--json` for `triage list`

**Current behavior:**
The PR adds a flag `--json` that prints the list of issues as JSON. The usual
case works, and the diff agrees with the command structure of the project. Two
gaps remain. Errors are printed as text and not as JSON. The new flag has no
tests.

**Desired behavior:**
With `--json`, all output on stdout is correct JSON, also for errors. The exit
codes of the command do not change. Without the flag, the output for people
does not change.

**Key interfaces:**
- With `--json`, the error path prints `{ "error": string }` and not text
- Use the serializer that the PR added. Do not add a second one

**Acceptance criteria:**
- [ ] `triage list --json` prints correct JSON when it is successful and when
      it fails
- [ ] The exit codes are the same as without the flag
- [ ] A test examines the output of `--json` for a successful case and an error
- [ ] The output without the flag is the same in each byte

**Out of scope:**
- To add `--json` to other commands
- To change the shape of the JSON that the PR defined for a successful case
```

### Bad agent brief

```markdown
## Agent Brief

**Summary:** Fix the triage bug

**What to do:**
The triage thing is broken. Look at the main file and fix it.
The function around line 150 has the issue.

**Files to change:**
- src/triage/handler.ts (line 150)
- src/types.ts (line 42)
```

This brief is bad for these reasons:

- It has no category.
- Its description is not clear ("the triage thing is broken").
- It refers to file paths and line numbers that become incorrect.
- It has no acceptance criteria.
- It has no limits for the scope.
- It does not describe the current behavior and the desired behavior.
