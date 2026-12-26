---
name: setup
description: "Initial Step: prepare the repository for the other commands."
disable-model-invocation: true
---

# Setup

Write the configuration that the other skills use in this repository:

- **Purpose**: what the repository is for. Ask only when nothing in the repository tells you.
- **Issue tracker**: where the issues are. The default is GitHub. Local markdown files are also possible.
- **Triage labels**: the names of the labels for the standard triage roles.
- **Domain documents**: where `GLOSSARY.md` and the ADRs are, and the rules for how to read them.
- **Related repositories**: the other repositories that give an agent useful facts, if there are any.

At the end, this skill offers to ask the user about the tech stack, and records the decisions as an ADR.

This skill is not a fixed script. Examine the repository, show what you found, ask the user to agree, and then write.

## Process

### 1. Examine the repository

Look at the repository to learn its current condition. Read what exists, and do not guess:

- `git remote -v` and `.git/config`: is this a GitHub repository? Which one?
- The purpose of the repository. Look in the `README`, in the description in the manifest, or at the start of `AGENTS.md` / `CLAUDE.md`.
- `AGENTS.md` and `CLAUDE.md` at the root: does one of them exist? Does it contain a section `## Agent skills`?
- `GLOSSARY.md` and `GLOSSARY-MAP.md` at the root, and the old names `CONTEXT.md` / `CONTEXT-MAP.md`. If a file with an old name exists, offer to give it the new name with `git mv`. If the user agrees, change the names in `docs/agents/domain.md` also.
- `docs/adr/` and all `src/*/docs/adr/` folders.
- `docs/agents/`: does it contain files from an earlier run of this skill?
- `gh label list` for a GitHub repository: does the tracker have labels that do the work of the triage roles?
- `journal/`, or the older `.scratch/`: the repository possibly uses local markdown files as its issue tracker.
- Signs of a monorepo: a `pnpm-workspace.yaml`, a `workspaces` field in `package.json`, or `packages/*` folders that each have their own `src/`. Only a large repository with more than one package has them. If there are no such signs, the repository has a single context. This is the usual case.
- Tests: the test files, the commands for tests, type checks and lint in the manifests, and the CI job that runs them.
- Possible related repositories: `.gitmodules`, path or git dependencies in the manifests, and adjacent folders whose `git remote` has the same owner.

### 2. Show what you found and ask

Tell the user in a few words what exists and what does not exist. Then do the sections in sequence. Do one section, get one answer, and then do the next section.

Start each section with the recommended answer, so that the user can agree with one word. Give an explanation of one line only when there is a real decision. If step 1 gave the answer, do not do the section. For example, do not do section C when there is no monorepo.

**The purpose is first.** If you found a purpose, tell the user and continue. If you found none, ask this before section A:

> What is this repository for?

One or two sentences are sufficient: what it does, and who uses it. If the code gives a possible answer, recommend that answer.

**Section A: Issue tracker.**

> Explanation: The "issue tracker" is the location of the issues for this repository. Skills such as `outline`, `implement`, `report-bug` and `triage` read it and write to it. They must know if they run `gh issue create`, write a markdown file in `journal/`, or do a different procedure that you describe. Select the location where you keep the tasks for this repository.

If a `git remote` points to GitHub, propose GitHub. If not, or if the user asks for a different tracker, offer these:

- **GitHub**: the issues are in GitHub Issues of the repository. The skills use the `gh` CLI.
- **Local markdown**: the issues are files in `journal/<feature>/` in this repository. This is good for a project of one person, or for a repository without a remote. If the repository keeps its issues in `.scratch/`, keep that folder, and write its name in place of `journal/`.
- **Other** (Jira, Linear and more): ask the user to describe the procedure in one paragraph. Record the procedure as text without a template.

Record the decision in `docs/agents/issue-tracker.md`. The template for GitHub has a setting "PRs as a request surface", which is **off**. Keep it off, and do not speak about it. The user can change the setting in the file later.

A GitHub tracker must have a repository that you can connect to. If the user selects GitHub and no `git remote` points to GitHub, get the URL of the repository from the user. Connect it with `git remote add origin <url>`, and run `git init` first if necessary. The connection is complete when `gh repo view` prints the project from this folder. If it does not, stop, and tell the user what is missing.

**Section B: Triage labels.** Use the standard roles, and give each label the name of its role. The labels for the state are `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`. The labels for the type are `bug` and `enhancement`. Write them, and do not ask.

If `docs/agents/triage-labels.md` exists, do not change it. If the tracker has labels for these roles with different names, propose to connect the roles to those labels. An example is `bug:triage` for `needs-triage`. Ask the user to agree. Thus `triage` uses the existing labels and does not make a second set.

**Section C: Domain documents.** The default is a **single context**: one `GLOSSARY.md` and `docs/adr/` at the root. This is correct for almost all repositories. Write it, and do not ask.

Offer **multiple contexts** only when you found signs of a monorepo. In this layout, a `GLOSSARY-MAP.md` at the root points to one `GLOSSARY.md` for each context. If you offer it, ask the user which layout is correct.

**Section D: Related repositories.** Ask only one question. Recommend the repositories that you found. If you found none, recommend **none**:

> Which other repositories give an agent useful facts about this one?

> Explanation: This repository uses facts from a related repository. Examples are the API that it calls, a library that it shares, or the app that uses it. Then the skills read these facts and do not ask you for them. They change a related repository only through an issue in its own tracker.

For each repository that the user names, record what it is and when to read it. Record also its remote and its local path. The default path is the adjacent folder `../<name>`. If the answer is **none**, write nothing for this section.

### 3. Let the user correct the draft

Show the user a draft of these parts:

- The lines about the purpose, if the user gave the purpose in step 2.
- The block `## Agent skills` for `CLAUDE.md` or `AGENTS.md`. Step 4 tells you which file to use.
- The contents of `docs/agents/issue-tracker.md`, `docs/agents/domain.md` and `docs/agents/triage-labels.md`. Add `docs/agents/related-repositories.md` if section D named a repository.
- What `docs/testing.md` will contain: the test types and the commands that you found.

Let the user edit the draft before you write.

### 4. Write

**Select the file to edit:**

- If `CLAUDE.md` exists, edit it.
- If only `AGENTS.md` exists, edit it.
- If the two files do not exist, ask the user which one to make. Do not decide for the user.

Never make a second file: if one of the two exists, edit that one.

If the user gave the purpose in step 2, write it immediately below the title of the file. The title of a new file is the name that the user gave to the project. If there is no such name, use the name of the repository.

If the file already has a block `## Agent skills`, update its contents. Do not add a second block. Do not change what the user wrote in the other sections.

This is the block:

```markdown
## Agent skills

### Issue tracker

[one line: where the issues are]. See `docs/agents/issue-tracker.md`.

### Triage labels

[one line: the labels]. See `docs/agents/triage-labels.md`.

### Domain documents

[one line: "single context" or "multiple contexts"]. See `docs/agents/domain.md`.

### Related repositories

[one line that names each repository and tells what it is]. See `docs/agents/related-repositories.md`.

### Language

Write the documentation of this project in Simplified Technical English. See `docs/agents/domain.md`.
```

Include `### Related repositories` only if section D named a repository.

For GitHub, make each label that section B selected and that the tracker does not have (`gh label create`).

Then write the files in `docs/agents/`. Start from these templates in the folder of this skill:

- [issue-tracker-github.md](./issue-tracker-github.md): issues on GitHub
- [issue-tracker-local.md](./issue-tracker-local.md): issues in local markdown files
- [triage-labels.md](./triage-labels.md): the labels for the roles
- [domain.md](./domain.md): the domain documents, their layout and the rules for them
- [related-repositories.md](./related-repositories.md): the related repositories and the rules for them

For an "other" issue tracker, write `docs/agents/issue-tracker.md` from the description of the user.

If the repository has tests, call the Skill tool with "nib:testing" to write `docs/testing.md`. If it has no tests, do not write that file. `/nib:implement` writes it with the first test.

### 5. Offer questions about the tech stack

If `docs/adr/` contains an ADR about the tech stack, do not do this step. If not, ask only this question:

> Do you want me to ask you questions about the tech stack? (recommended: **yes**)

If the answer is **yes**, call the Skill tool two times, for "nib:grilling" and "nib:domain-modeling". Grill the user about the technology that is expensive to replace: the language and the runtime, the framework, the data store, the hosting, and more. Read the manifests and the configuration first. What the repository uses now is a fact that you can find yourself. Thus ask why the user selected it, and what is not decided.

You are done when the user agrees to the decisions, and one ADR in `docs/adr/` at the root records each decision with its reason.

### 6. Complete the work

Commit the files that this run wrote, and no other files, on the current branch. `/nib:implement` builds in a worktree, and a worktree contains only committed files. Tell the user to push that commit.

Then tell the user that the setup is complete, and which skills will read these files. If you found no test command, or no CI job that runs it, tell the user. Recommend to add it first, because `/nib:implement` must have it. Tell the user that they can edit `docs/agents/*.md` directly. It is necessary to run this skill again only to change the issue tracker or to start from the beginning.
