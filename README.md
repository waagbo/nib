# Fine Nib

A small, focused set of development skills for coding agents, shipped as the **nib** plugin.

Built on the ideas in Matt Pocock's skill flow, cut down to the essentials: few skills, each doing one thing, each easy to understand.

## Install

Copilot CLI:

```sh
copilot plugin marketplace add waagbo/nib
copilot plugin install nib@nib
```

Claude Code:

```text
/plugin marketplace add waagbo/nib
/plugin install nib@nib
```

## The flow

![The flow: /nib:setup once per repo, then /nib:sketch and /nib:outline in one session, then /nib:write in a fresh session per run until no slice remains.](docs/flow.drawio.svg)

| Step | Command | What it does |
| ---- | ------- | ------------ |
| 0 | [`/nib:setup`](skills/setup/SKILL.md) | Configures a repo for the other skills: issue tracker, triage labels, domain doc layout, related repos. Offers to grill you on the tech stack and record it as an ADR. Run once per repo. |
| 1 | [`/nib:sketch`](skills/sketch/SKILL.md) | Interviews you until what to build is sharp, writing the glossary and ADRs as it goes. Questions the code will answer faster are parked, not debated. |
| 2 | [`/nib:outline`](skills/outline/SKILL.md) | Publishes one issue: a short spec plus the vertical slices that build it. Run it in the same session as `sketch`. |
| 3 | [`/nib:write`](skills/write/SKILL.md) | Builds the next slice test-first, reviews it, commits it, then rewrites the rest of the outline to fit what the build taught. Run it once per slice, each in a fresh session. Slices the outline marks parallel are built together, one subagent each. |

The outline is a draft, not a contract: it lives in one issue, and every `write` ends by correcting it.

### Beside the flow

| Command | What it does |
| ------- | ------------ |
| [`/nib:triage`](skills/triage/SKILL.md) | Moves incoming issues and external PRs through triage roles until they are ready for `/nib:write`. |
| [`/nib:retro`](skills/retro/SKILL.md) | Looks back over a session and suggests improvements to the agent's environment: checks, standards, steering files. |

### Under the hood

Those six commands are the whole `/nib:` menu. They lean on internal skills the agent loads by itself: [grilling](skills/grilling/SKILL.md), [domain-modeling](skills/domain-modeling/SKILL.md), [tdd](skills/tdd/SKILL.md), [code-review](skills/code-review/SKILL.md), [codebase-design](skills/codebase-design/SKILL.md), and [writing-for-agents](skills/writing-for-agents/SKILL.md).

## Credits

Some skills start as copies of [Matt Pocock's skills](https://github.com/mattpocock/skills) (MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Develop

```sh
npm install
npm run check            # validates every skill; CI runs the same
scripts/link-skills.sh   # symlinks skills into ~/.agents/skills and ~/.claude/skills
```

A skill is one folder: `skills/<name>/SKILL.md`. Both Copilot CLI and Claude Code discover it from there, so there is no manifest list to update. See [AGENTS.md](AGENTS.md) for the conventions.
