---
name: setup
description: "Initial Step: configure the repository for the other commands."
disable-model-invocation: true
---

# Setup

Scaffold the per-repository configuration that the engineering skills assume:

- **Purpose**: what the repository is for, asked only when nothing in the repository states it
- **Issue tracker**: where issues live (GitHub by default; local markdown is also supported out of the box)
- **Triage labels**: the strings used for the canonical triage roles
- **Domain docs**: where `GLOSSARY.md` and ADRs live, and the consumer rules for reading them
- **Related repositories**: the other repositories an agent should read for context, when there are any

It closes by grilling the user on the tech stack, when they want that, and recording the choices as an ADR.

This is a prompt-driven skill, not a deterministic script. Explore, present one proposal, and write once the user agrees.

## Process

### 1. Explore

Look at the current repository to understand its starting state. Read whatever exists; don't assume:

- `git remote -v` and `.git/config`: is this a GitHub repository? Which one?
- The repository's purpose: what it is for, as stated in the `README`, the manifest's description, or the opening of `AGENTS.md` / `CLAUDE.md`.
- `AGENTS.md` and `CLAUDE.md` at the repository root: does either exist? Is there already an `## Agent skills` section in either?
- `GLOSSARY.md` and `GLOSSARY-MAP.md` at the repository root, and the legacy `CONTEXT.md` / `CONTEXT-MAP.md`. If a legacy file exists, offer to `git mv` it to its `GLOSSARY` name and rewrite those names in `docs/agents/domain.md`.
- `docs/adr/` and any `src/*/docs/adr/` directories
- `docs/agents/`: does this skill's prior output already exist?
- On a GitHub repository, `gh label list`: does the tracker already have labels that play the triage roles?
- `journal/`, or the older `.scratch/`: a sign that a local-markdown issue tracker convention is already in use
- Monorepo signals: a `pnpm-workspace.yaml`, a `workspaces` field in `package.json`, or a populated `packages/*` with its own `src/`. These are present only in a genuinely large multi-package repository; their absence means single-context, which is almost every repository.
- Tests: the test files, the test, typecheck and lint commands in the manifests, and the CI job that runs them.
- Related repository candidates: `.gitmodules`, path or git dependencies in the manifests, and sibling directories whose `git remote` has the same owner as this repository.

### 2. Present one proposal

Put everything to the user in one message that ends your turn, so that a single "yes" accepts it all:

1. What's present and what's missing, in a few lines.
2. The choices of sections A to F as a numbered list, each with your recommended answer. Give a one-line explainer only when the choice genuinely branches, and leave out a choice that exploration already settled.
3. The draft those answers lead to: the `## Agent skills` block and the purpose lines in full, and one line on each file under `docs/agents/` and on `docs/testing.md`, saying what it will hold.

Write nothing before the user's answer. Come back with another question only when an answer opens one, such as the address of a GitHub repository, or when the user asks for changes.

**Purpose.** A purpose that exploration found is settled: state it in the summary and move on. When exploration found none, ask for it above the list:

> What is this repository for?

One or two sentences are enough: what it does and who uses it. When the code suggests an answer, offer it as the recommended one.

**Section A: Issue tracker.**

> Explainer: The "issue tracker" is where issues live for this repository. Skills like `outline`, `implement`, `report-bug` and `triage` read from and write to it. They need to know whether to call `gh issue create`, write a markdown file under `journal/`, or follow some other workflow you describe. Pick the place you actually track work for this repository.

Default posture: these skills were designed for GitHub. If a `git remote` points at GitHub, propose that.
Otherwise (or if the user prefers), offer:

- **GitHub**: issues live in the repository's GitHub Issues (uses the `gh` CLI)
- **Local markdown**: issues live as files under `journal/<feature>/` in this repository (good for solo projects or repositories without a remote). A repository that already keeps them in `.scratch/` keeps that folder: write its name in place of `journal/`.
- **Other** (Jira, Linear, etc.): ask the user to describe the workflow in one paragraph; the skill will record it as freeform prose

Record the choice in `docs/agents/issue-tracker.md`. The GitHub template carries a "PRs as a request surface" flag, defaulted **off**. Leave it off and don't raise it: a user who wants external PRs in the triage queue can flip the flag in the file later.

A GitHub tracker needs a reachable repository. When the user picks it and no `git remote` points at GitHub, get the repository URL from them and wire it up (`git init` if needed, `git remote add origin <url>`) before going further. Done when `gh repo view` prints the project from inside this directory; if it can't, stop and tell the user what's missing.

**Section B: Triage label vocabulary.** Default to the canonical roles, each label string equal to its name: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix` for the state, `bug` and `enhancement` for the kind. Write them without asking.

A vocabulary that is already set up stays: keep an existing `docs/agents/triage-labels.md` as it is. When the tracker already has labels playing these roles under other names (e.g. `bug:triage` for `needs-triage`), propose mapping the roles to them, so `triage` applies existing labels instead of creating duplicates.

**Section C: Domain docs.** Default to **single-context** (one `GLOSSARY.md` + `docs/adr/` at the repository root). This fits almost every repository; write it without asking.

Offer **multi-context** (a root `GLOSSARY-MAP.md` pointing to per-context `GLOSSARY.md` files) only when exploration found monorepo signals.

**Section D: Related repositories.** Recommend the candidates exploration found, or **none** when it found none.

> Explainer: A related repository is one this repository's work depends on knowing: the API it calls, a library it shares, the app that consumes it. The skills read it for facts they would otherwise ask you for, and change it only through an issue in its own tracker.

For each repository the user names, record what it is and when to read it, its remote, and its local path (default: the sibling directory `../<name>`). On **none**, this section writes nothing.

**Section E: The instruction file.** The `## Agent skills` block goes in `CLAUDE.md` when it exists, else in `AGENTS.md` when that exists. When neither does, recommend `CLAUDE.md` in Claude Code and `AGENTS.md` in any other harness.

**Section F: Tech stack.** Recommend that you grill the user on the tech stack next and record it as an ADR. Leave this out when `docs/adr/` already holds one on the tech stack.

### 3. Write

Put the block in the file agreed in Section E. When one of the two files exists, edit that one: a second instruction file is never created beside it.

A purpose collected in step 2 goes at the top of the chosen file, directly under its title. A new file gets the project's name as its title: the name the user gave it, or the repository name when they gave none.

If an `## Agent skills` block already exists in the chosen file, update its contents in-place rather than appending a duplicate. Don't overwrite user edits to the surrounding sections.

The block:

```markdown
## Agent skills

### Issue tracker

[one-line summary of where issues are tracked]. See `docs/agents/issue-tracker.md`.

### Triage labels

[one-line summary of the label vocabulary]. See `docs/agents/triage-labels.md`.

### Domain docs

[one-line summary of layout: "single-context" or "multi-context"]. See `docs/agents/domain.md`.

### Related repositories

[one line naming each repository and what it is]. See `docs/agents/related-repositories.md`.
```

The `### Related repositories` entry belongs in the block only when Section D named a repository.

On GitHub, create each configured label the tracker lacks (`gh label create`).

Then write the docs files using the seed templates in this skill folder as a starting point:

- [issue-tracker-github.md](./issue-tracker-github.md): GitHub issue tracker
- [issue-tracker-local.md](./issue-tracker-local.md): local-markdown issue tracker
- [triage-labels.md](./triage-labels.md): label mapping
- [domain.md](./domain.md): domain doc consumer rules + layout
- [related-repositories.md](./related-repositories.md): related repository pointers + rules for reading them

For "other" issue trackers, write `docs/agents/issue-tracker.md` from scratch using the user's description.

When the repository has tests, call the Skill tool with "nib:testing" to write `docs/testing.md` from them. Without tests there is nothing to write yet: `/nib:implement` writes the file with the first test.

### 4. Grill the tech stack

Only when the user agreed to it in Section F. Call the Skill tool twice, for "nib:grilling" and "nib:domain-modeling", and grill the technology choices that carry lock-in: language and runtime, framework, data store, hosting, and whatever else would be costly to swap.

Read the manifests, the config and the design documents first. What they already fix is a fact, so record it, with its reason as an assumption when they give none. The version of a runtime or a database is the one installed here, for as long as it is supported.

Done when the user confirms the choices and one ADR in the root `docs/adr/` records each of them with its reason.

### 5. Done

Commit the files this run wrote and nothing else, on the current branch: `/nib:implement` and `/nib:vibe` build in a worktree, which holds only what is committed. Tell the user to push that commit.

Then tell the user the setup is complete and which engineering skills will now read from these files. When exploration found no test command, or no CI job that runs it, say so and recommend adding it first: `/nib:implement` relies on it. Mention they can edit `docs/agents/*.md` directly later; re-running this skill is only necessary if they want to switch issue trackers or restart from scratch.

End with these lines. The session is a new one because an agent reads the instruction file when it starts:

> Next step: Run `/nib:sketch` in a new fresh session.
> For a prototype or a tool of your own, run `/nib:user-story` there instead.

When another command of this session sent the user here, the next step is that command, in the same session.
