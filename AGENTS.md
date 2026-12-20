This repo is the `nib` marketplace shipping one plugin, also named `nib`: a deliberately small set of development skills. Simplicity is the product. A new skill, file, or section earns its place only by making the flow easier to understand or use.

## Adding or changing a skill

1. Create `skills/<name>/SKILL.md` with `name` and `description` frontmatter. `<name>` is lowercase-kebab-case and identical to the folder.
2. Choose invocation. Every skill is exactly one of two kinds, so the `/nib:` menu shows the flow and nothing else. A **command** is typed by the user (`disable-model-invocation: true`, one-line human-facing description). An **internal** skill is reached only by other skills (`user-invocable: false`; the description carries the trigger words). A skill calls an internal one through the Skill tool as `nib:<name>`.
3. Keep it to one `SKILL.md`. Add a sibling file only for material some runs never need, and point to it from `SKILL.md`.
4. Link it from `README.md` as `skills/<name>/SKILL.md`: a command in the flow tables, an internal skill in the **Under the hood** list.
5. Run `npm run check` until it passes. It enforces the layout, frontmatter, invocation kind, and README link.

When writing skill prose, load the `writing-for-agents` skill if it is available.

## Releasing

Bump `version` in `.claude-plugin/plugin.json`. Its `name` is the command prefix (`/nib:sketch`); keep it identical to the plugin's entry name in `marketplace.json`. Run `claude plugin validate .` after touching either file in `.claude-plugin/`. Its warning about the root `CLAUDE.md` is expected: that file is for contributors, not plugin users.
