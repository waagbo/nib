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

Run [`/nib:setup`](skills/setup/SKILL.md) once per repository. It configures the repository for the other skills: issue tracker, triage labels, domain doc layout, related repositories. It writes down how the repository is tested. It shows one proposal, and a single yes accepts it. It also offers to grill you on the tech stack and record it as an ADR.

Then pick a flow for what you are building. Each step ends by naming the next one, and says whether to run it in the same session or a new one.

| Flow | Use it for | How it works |
| ---- | ---------- | ------------ |
| [Agentic Engineering](#agentic-engineering) | Apps that people rely on | You settle the plan. The agent builds it slice by slice, and each slice is reviewed. |
| [Vibe Coding](#vibe-coding) | Prototypes and your own tools | You settle the rules in a user story. The agent builds all of it on its own. |

In our benchmark of one small app, building with Vibe Coding cost about a quarter of Agentic Engineering. The price is that the agent builds what the story says, and tends to forget what it leaves out.

<img src="docs/flow.drawio.svg" alt="Two flows, after /nib:setup once per repository. Agentic Engineering, for apps that people rely on: /nib:sketch and /nib:outline in one session, then /nib:implement in a fresh session per run until no slice remains. Below it, /nib:experiment takes a question from the sketch that talking can't settle and returns a verdict. Vibe Coding, for prototypes and your own tools: /nib:user-story posts the story as an issue, then /nib:vibe builds it in a fresh session, in two passes.">

### Agentic Engineering

| Step | Command | What it does |
| ---- | ------- | ------------ |
| 1 | [`/nib:sketch`](skills/sketch/SKILL.md) | Interviews you until what to build is sharp, writing the glossary and ADRs as it goes. It asks only what you alone can decide. Everything else it assumes, and lists for you to correct. Questions the code will answer faster are parked, not debated. |
| 2 | [`/nib:outline`](skills/outline/SKILL.md) | Publishes one issue: a short specification plus the vertical slices that build it. The slices also say what happens when a connection fails, and what each screen shows while it loads or when it is empty. When the feature changes the structure of the system or its security, it adds the change to the architecture and security diagrams and their summary in `docs/`. Its documents go on the feature's own branch, so your current branch stays as it was. Run it in the same session as `sketch`. |
| 3 | [`/nib:implement`](skills/implement/SKILL.md) | Builds the next slice test-first, reviews it, commits it, then rewrites the rest of the outline to fit what the build taught. A slice counts as built once every acceptance criterion is proven by a test or a check. A small slice gets a lighter review. It keeps the testing and architecture documents true. Each feature is built in its own git worktree and branch, so your main checkout stays free for other work. The branch is pushed after every run, so the next session can continue on another machine. Once the feature is merged, its worktree is removed and its issue closed. Run it once per slice, each in a fresh session. When several slices are ready, it asks whether to build them in one run. Each gets its own subagent: in parallel when the slices are independent, in order when they might overlap. |

The outline is a draft, not a contract: it lives in one issue, and every `implement` ends by revising it.

### Vibe Coding

| Step | Command | What it does |
| ---- | ------- | ------------ |
| 1 | [`/nib:user-story`](skills/user-story/SKILL.md) | Helps you write a user story and posts it as an issue. The story has three parts: a summary, the functional requirements, and the technical requirements. It asks about what is easily forgotten, such as limits, failing connections, and who may do what. It points to your glossary, architecture and testing documents instead of repeating them. |
| 2 | [`/nib:vibe`](skills/vibe/SKILL.md) | Builds the story of one issue, such as `/nib:vibe 42`, in two passes without asking you anything. A developer builds it test-first, and writes the architecture and testing documents. Then a fresh QA developer goes over it, and fixes the bugs it finds. It works in its own git worktree and branch. At the end it reports what it decided on its own, and asks how to land the branch. |

A permission prompt stops a pass until you answer it. Start `vibe` in a mode that runs without them, such as auto mode in Claude Code.

### Optional

| Command | What it does |
| ------- | ------------ |
| [`/nib:experiment`](skills/experiment/SKILL.md) | Builds a throwaway prototype that answers one design question, such as whether a state model holds or what a page should look like. Run it in its own session and bring the verdict back to `sketch`. |
| [`/nib:documentation`](skills/documentation/SKILL.md) | Writes the architecture document, the testing document and the user stories from the code, or brings them up to date. It works on any repository, also without the rest of the flow. |
| [`/nib:report-bug`](skills/report-bug/SKILL.md) | Asks what is missing from your report, finds the cause, and files the bug as an issue. It offers to fix a small bug right away. A bigger one is left ready for `/nib:implement`. |
| [`/nib:triage`](skills/triage/SKILL.md) | Moves incoming issues and external PRs through triage roles until they are ready for `/nib:implement`. |
| [`/nib:retro`](skills/retro/SKILL.md) | Looks back over a session and suggests improvements to the agent's environment: checks, standards, steering files. |

### Documents it keeps

The steps keep these documents in your repository true as you build. For code that is already there, `/nib:documentation` writes them:

| Document | What it tells you |
| -------- | ----------------- |
| `docs/architecture.md` | The parts of the system and how they fit together. A second diagram shows the security: who gets in, how they log in, and where sensitive data and secrets are kept. The security section also says which actions are recorded, where that audit log is kept, and how to trace a change back to who made it. Planned parts are dashed until they are built. |
| `docs/testing.md` | The test types and how to run them, what each part's tests cover, what is checked by hand, and what is not covered. A diagram shows what starts each type, which tool runs it, and what it runs against. |
| User stories | What users can do, whether it is implemented, and which tests cover it. With GitHub as the issue tracker, each story is an issue. With local issues, they are in `docs/user-stories.md`. |

The architecture and testing documents are in Simplified Technical English: short sentences, simple verbs, and one word for one thing.

The three diagrams are in the style of the one above, in `docs/architecture/` and `docs/testing/`. You can edit them in draw.io: the agent keeps your layout. Drawing them needs `python3`.

### Under the hood

The eleven commands above are the whole `/nib:` menu. They lean on internal skills the agent loads by itself: [grilling](skills/grilling/SKILL.md), [domain-modeling](skills/domain-modeling/SKILL.md), [tdd](skills/tdd/SKILL.md), [code-review](skills/code-review/SKILL.md), [architecture](skills/architecture/SKILL.md), [testing](skills/testing/SKILL.md), [stories](skills/stories/SKILL.md), [diagram](skills/diagram/SKILL.md), [technical-english](skills/technical-english/SKILL.md), [pr](skills/pr/SKILL.md), [prototype](skills/prototype/SKILL.md), and [writing-for-agents](skills/writing-for-agents/SKILL.md).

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
