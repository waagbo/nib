This repository is the `nib` marketplace shipping one plugin, also named `nib`: a deliberately small set of development skills. Simplicity is the product. A new skill, file, or section earns its place only by making the flow easier to understand or use.

## Adding or changing a skill

1. Create `skills/<name>/SKILL.md` with `name` and `description` frontmatter. `<name>` is lowercase-kebab-case and identical to the folder.
2. Choose invocation. Every skill is exactly one of two kinds, so the `/nib:` menu shows the flow and nothing else. A **command** is typed by the user (`disable-model-invocation: true`, one-line human-facing description). An **internal** skill is reached only by other skills (`user-invocable: false`; the description carries the trigger words). A skill calls an internal one through the Skill tool as `nib:<name>`. That tool cannot call a command, so a skill that continues as one reads its `SKILL.md`: `report-bug` and `vibe` do this with `implement`.
3. When the user is expected to run another command next, let the skill end on that line, in this form: ``Next step: Run `/nib:<name>` in the same session.`` or ``Next step: Run `/nib:<name>` in a new fresh session.`` Same session when the next command needs this conversation, a new one when it reads everything from files and the issue.
4. Keep it to one `SKILL.md`. Add a sibling file only for material some runs never need, or for a script a run executes, and point to it from `SKILL.md`.
5. Link it from `README.md` as `skills/<name>/SKILL.md`: a command in the flow tables, an internal skill in the **Under the hood** list.
6. Run `npm run check` until it passes. It enforces the layout, frontmatter, invocation kind, and README link.

The flow diagram, `docs/flow.drawio.svg`, is drawn from the draw.io source inside it. After editing it, run `python3 skills/diagram/draw.py draw docs/flow.drawio.svg docs/flow.drawio.svg`: `npm run check` fails when picture and source differ.

When writing skill prose, load the `writing-for-agents` skill if it is available.

## Voice

A fine nib draws thin, exact lines. The text people read follows suit: the README, command descriptions, the flow diagram, and the questions a skill puts to the user.

- Short sentences, plain words, one idea each.
- Plain verbs name the three steps of Agentic Engineering: `sketch`, `outline`, `implement`. Familiar words name the other commands and explain the steps: grill, prototype, revise.
- Words in full: "repository" and "specification", where the clipped forms would be "repo" and "spec".
- A command's description is one line that opens with `Initial Step:`, `Step <n>:`, `Vibe Step <n>:`, or `Optional:`.

## Releasing

Bump `version` in `.claude-plugin/plugin.json`. Its `name` is the command prefix (`/nib:sketch`); keep it identical to the plugin's entry name in `marketplace.json`. Run `claude plugin validate .` after touching either file in `.claude-plugin/`. Its warning about the root `CLAUDE.md` is expected: that file is for contributors, not plugin users.
