---
name: pr
description: "Write the body of a pull request. Use when you write or change a PR body."
user-invocable: false
metadata:
  credits:
    skill: show-me
    author: Dex Horthy
    organisation: Humanlayer
    url: "https://github.com/humanlayer/skills/blob/main/plugins/show-me/skills/show-me/SKILL.md"
---

The PR rules of the repository are more important than this skill. Find them before you write:

- **PR template**: `pull_request_template.md` at the root of the repository, in `docs/` or in `.github/`. A folder `PULL_REQUEST_TEMPLATE/` contains more than one template. Use the template that agrees with the change. If no template clearly agrees, ask.
- **`CONTRIBUTING.md`**: the necessary sections, checklists and sign-off lines.
- **Format of the title**: one of these files gives it, or the last merged PRs show it (`gh pr list --state merged --limit 5`).

If the repository has a template, it gives the structure of the body. Put Summary, Evidence and Merge Danger into its related sections. If a part has no related section, add it at the bottom. Fill in all other parts of the template.

Refer to the issue of the work. Write `Closes #<issue>` when this PR completes it. Write `Part of #<issue>` when slices of its outline remain.

Call the Skill tool with "nib:technical-english", and write the title and the body in that language.

If the repository has no template, use this template for the PR body:

```markdown
## Summary

<diagram, sketch of a diff, or tree>

## Evidence

- **Before:** <a screenshot, an output, or a test that fails>
  **After:** <a screenshot, an output, or a test that passes>

## Merge Danger

**Door:** <one-way or two-way>

<optional: description>

**Blast Radius:** <one-word description>

<optional: possible effects of the merge>
```

## Sections

Do not write an introduction, and keep the text short. Use the domain language of the user from `GLOSSARY.md`.

### Summary

Select the smallest view that makes the most important point clear.

- Show logic or an algorithm as pseudocode:

```text
on(save)
  if content is unchanged
    return cached result
  write new content
  return fresh result
```

- Show the control flow of the program as a call tree:

```text
submitForm
  createSession
    persistPrompt
    launchAgent
  navigateToSession
```

- Show the structure of the user interface as a component tree. Include the state and the limits of modules that are important:

```text
<SessionPage> (apps/example/src/routes/session.tsx)
  useSessionEvents()
  <SessionToolbar>
    <RunSkillButton> (packages/ui)
```

- Show the work of each file, or a wide refactor, as a file tree with few levels:

```text
src/
├── commands/       # parses user actions
├── sessions/       # owns session state
└── transport/      # sends API requests
```

- Show how components work together, the control flow or the data flow with Mermaid:

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Daemon
    User->>UI: choose command
    UI->>Daemon: send expanded prompt
    Daemon-->>UI: stream result
```

- Use `diff` to show a change in a structure that exists. The shape of the diff must agree with the topic.

For a component change:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

For a change of the file layout:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

For a change of the call tree or the call stack:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
-  navigateToSession
+  navigateToSession
+    subscribeToEvents
```

For a change of the state or the control flow:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

- Show the full block when most of it is new. Show it also when a part of the block hides the owner or the sequence. Do the same when the user must copy the result:

```ts
function expandSkill(command: string): string {
  const skillName = command.slice(1);
  return `use the ${skillName} skill`;
}
```

#### Guidance

Put each picture adjacent to the short text that it explains. Keep only the calls, files, props, states and limits that answer the question of the reader.

You can use one or more of these views, but usually not all of them. Do not give the reader too much.

### Evidence

Give clear evidence that the change works. Show the condition before the change and after it.

Screenshots are the best evidence for a change that the user can see. Use them when the environment lets you make them.

The next best evidence comes from a run: test results or the output of the console. Show the exact test that failed before and passes now, as pseudocode.

### Merge Danger

Tell if the change is a one-way door or a two-way door. You can go back through a two-way door, but not through a one-way door. If a PR is cheap to reverse, its risk is low. A change that destroys data, or that is difficult to reverse, is a one-way door.

The blast radius tells how much this PR can have an effect on. Think about all possible effects. Examples are a layout that moves, consumers that stop working, or a page that is not correct on a phone.
