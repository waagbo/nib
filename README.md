# nib

A small, focused set of development skills for coding agents, shipped as the **fine-nib** plugin.

Built on the ideas in Matt Pocock's skill flow, cut down to the essentials: few skills, each doing one thing, each easy to understand.

## Install

Copilot CLI:

```sh
copilot plugin marketplace add waagbo/nib
copilot plugin install fine-nib@nib
```

Claude Code:

```text
/plugin marketplace add waagbo/nib
/plugin install fine-nib@nib
```

## Skills

| Skill | Invoked by | What it does |
| ----- | ---------- | ------------ |

_No skills yet._

## Develop

```sh
npm install
npm run check            # validates every skill; CI runs the same
scripts/link-skills.sh   # symlinks skills into ~/.agents/skills and ~/.claude/skills
```

A skill is one folder: `skills/<name>/SKILL.md`. Both Copilot CLI and Claude Code discover it from there, so there is no manifest list to update. See [AGENTS.md](AGENTS.md) for the conventions.
