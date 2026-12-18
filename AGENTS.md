This repo is the `nib` marketplace shipping one plugin, `fine-nib`: a deliberately small set of development skills. Simplicity is the product. A new skill, file, or section earns its place only by making the flow easier to understand or use.

## Adding or changing a skill

1. Create `skills/<name>/SKILL.md` with `name` and `description` frontmatter. `<name>` is lowercase-kebab-case and identical to the folder.
2. Choose invocation. Default to **user-invoked** (`disable-model-invocation: true`, one-line human-facing description). Make it **model-invoked** only when the agent or another skill must reach it unprompted; then the description carries the trigger words.
3. Keep it to one `SKILL.md`. Add a sibling file only for material some runs never need, and point to it from `SKILL.md`.
4. Add a row to the **Skills** table in `README.md`, linking the name to `skills/<name>/SKILL.md`.
5. Run `npm run check` until it passes. It enforces the layout, frontmatter, and README link.

When writing skill prose, load the `writing-for-agents` skill if it is available.

## Releasing

Bump `version` in `.claude-plugin/plugin.json`. Run `claude plugin validate .` after touching either file in `.claude-plugin/`. Its warning about the root `CLAUDE.md` is expected: that file is for contributors, not plugin users.
