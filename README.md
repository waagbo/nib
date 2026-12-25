# Fine Nib
<img width="145" alt="fine-nib" align="left" src="https://github.com/user-attachments/assets/d37f6191-d651-43cf-ab26-4fe4914f2305" />

A small and elegant set of coding skills for AI agents, shipped as the *nib* plugin.

Inspired by the craftsmanship of classical writing instruments, *nib* aims to be a tool that helps you express yourself,
rather than a ceremony to be performed. It is made for engineers who value results over rituals.

It builds on Matt Pocock's skill flow, cut down to the essentials: fewer skills, each with a clear purpose.
This favors short, agile iterations over long, waterfall-like sessions.<br><br>

## Installation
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

## Getting Started

<img src="docs/flow.drawio.svg" alt="The flow: /nib:setup once per repository, then /nib:design and /nib:outline in one session, then /nib:implement in a fresh session per run until no slice remains. Beside it, /nib:experiment takes a question from the design that talking can't settle and returns a verdict.">

| Step | Command | What it does |
| ---- | ------- | ------------ |
| Setup | [`/nib:setup`](skills/setup/SKILL.md) | Configures a repository for the other skills: issue tracker, triage labels, domain doc layout, related repositories. Offers to grill you on the tech stack and record it as an ADR. Run once per repository. |
| 1 | [`/nib:design`](skills/design/SKILL.md) | Interviews you until what to build is sharp, writing the glossary and ADRs as it goes. Questions the code will answer faster are parked, not debated. |
| 2 | [`/nib:outline`](skills/outline/SKILL.md) | Publishes one issue: a short specification plus the vertical slices that build it. When the feature changes the structure of the system, it adds the change to the architecture diagram and summary in `docs/`. Run it in the same session as `design`. |
| 3 | [`/nib:implement`](skills/implement/SKILL.md) | Builds the next slice test-first, reviews it, commits it, then rewrites the rest of the outline to fit what the build taught, and keeps the architecture diagram and summary true. Each feature is built in its own git worktree and branch, so your main checkout stays free for other work. Once the feature is merged, its worktree is removed and its issue closed. Run it once per slice, each in a fresh session. When several slices are ready, it asks whether to build them in one run. Each gets its own subagent: in parallel when the slices are independent, in order when they might overlap. |

The outline is a draft, not a contract: it lives in one issue, and every `implement` ends by revising it.

### Optional

| Command | What it does |
| ------- | ------------ |
| [`/nib:experiment`](skills/experiment/SKILL.md) | Builds a throwaway prototype that answers one design question, such as whether a state model holds or what a page should look like. Run it in its own session and bring the verdict back to `design`. |
| [`/nib:triage`](skills/triage/SKILL.md) | Moves incoming issues and external PRs through triage roles until they are ready for `/nib:implement`. |
| [`/nib:retro`](skills/retro/SKILL.md) | Looks back over a session and suggests improvements to the agent's environment: checks, standards, steering files. |

### Architecture diagram

`docs/architecture/architecture.drawio.svg` shows the parts of your system, in the style of the diagram above. `docs/architecture.md` says the same in words. Parts that are planned but not built are dashed. You can edit the diagram in draw.io: the agent keeps your layout. Drawing it needs `python3`.

### Under the hood

The seven commands above are the whole `/nib:` menu. They lean on internal skills the agent loads by itself: [grilling](skills/grilling/SKILL.md), [domain-modeling](skills/domain-modeling/SKILL.md), [tdd](skills/tdd/SKILL.md), [code-review](skills/code-review/SKILL.md), [codebase-design](skills/codebase-design/SKILL.md), [architecture](skills/architecture/SKILL.md), [pr](skills/pr/SKILL.md), [prototype](skills/prototype/SKILL.md), and [writing-for-agents](skills/writing-for-agents/SKILL.md).

In Claude Code, a [hook](hooks/session_title.py) titles each session after the command it is running, such as `Implement: #42 <issue title>`, so sessions are easy to find again. A title you set yourself is kept. It needs `python3`, and `gh` to look up issue titles.

## Credits

Some skills start as copies of [Matt Pocock's skills](https://github.com/mattpocock/skills) (MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Develop

```sh
npm install
npm run check            # validates every skill and the flow diagram; CI runs the same
claude --plugin-dir .    # Claude Code: runs this checkout in place of the installed plugin
scripts/link-skills.sh   # Copilot CLI: links this checkout's skills over the installed plugin
```

A skill is one folder: `skills/<name>/SKILL.md`. Both Copilot CLI and Claude Code discover it from there, so there is no manifest list to update. See [AGENTS.md](AGENTS.md) for the conventions.
