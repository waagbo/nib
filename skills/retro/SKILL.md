---
name: retro
description: "Optional: examine a session and improve the environment of the agent."
disable-model-invocation: true
---

The user asked for a **retrospective**. You propose improvements to the **environment** of the coding agent, so that later runs are better.

## Steps

1. Call the Skill tool with `nib:writing-for-agents` for the rules about documents for agents.

2. Read the primary sources of the session that the user gives. It is possibly necessary to search the session logs on this machine. If the user gives no session, use the current session.

3. Look for improvements in these categories.

- **Navigation**: was it easy for the agent to find the correct files? Are there hidden dependencies between files? Will a **navigation pointer** make it easier? _Use when_ the session took a long time to find some information.
- **Automatic checks**: can an automatic check find the mistakes that the agent made? Examples are lint, types, tests and checks of the file system.
  - Read the check commands of the repository first: the `lint` and `check` scripts in its `package.json` or build tool, and its CI workflow. If a check exists but nothing runs it, or it fails without a message, report that. Do not propose a second check.
  - A repository without a **guardrail** has no pre-commit hook and no CI job that runs lint, type checks or tests. This is also a result to report. It is not a neutral condition.
  - _Use when_ the agent made a mistake that an automatic check can find, or when the repository has no guardrail.
- **Coding standards**: must the **reviewer agent** get a new rule? Must you remove an existing rule or make it clearer? First, find the type of the violation:
  - A **mechanical** violation is a fixed pattern in the code, a forbidden API, the form of an import, or a rule for file locations. It always gets an automatic check. Use a custom lint rule, a new pre-commit hook or a new CI job. Select the cheapest one for the language and the existing guardrail.
  - A **judgment** is a rule that no guardrail can replace, such as "agrees with the style of the code around it", or the same structure in more than one file. Only these rules go into `CODING_STANDARDS.md`.
  - If you are not sure, propose the automatic check, and not a new rule.
  - _Use when_ the reviewer agent did not find a mistake.
- **Global AGENTS.md**: does it contain instructions that belong in the coding standards or in an automatic check? _Use when_ the AGENTS.md file is very large, in the repository or in the global configuration of the user.
- **Tool cost**: did the agent make expensive tool calls that can be cheaper? Does a custom tool (a CLI or an MCP server) use too many tokens? _Use when_ the agent made an expensive tool call.
- **No-ops**: look for instructions that do not change the behavior of the agent. _Use when_ the files with instructions are large.
- **Access to information**: look for ways to give the agent more information. Examples are the logs of the dev server, or read access to an external service. _Use when_ the agent did not have an important piece of information.

4. Show these improvements to the user. Put the most important one first.

## Reference

### Implementation and review

All work has two stages: implementation and review. The implementation agent has the most **context pressure**. It examines the code, writes code and corrects failures.

The review agent has the least context pressure. It gets a diff, so it does not have to examine all the code. Usually it does not write code.

Thus the review agent must apply the coding standards, and not the implementation agent.

### Files

You can use these files in the repository:

- `CLAUDE.md`/`AGENTS.md`: each agent that works in this repository gets these files in its context window. Keep them very short. Usually they contain only **navigation pointers** to other files.
- `CODING_STANDARDS.md`: the review reads this file, and the implementation does not. If it has more than 1,000 lines, add **navigation pointers** to files in the documentation.
- Documents: use them as reference files that other files point to. Look for an existing document before you write a new one.
- Skills: use a skill for a document that the agent must find itself, because its description is in the context window. Use a skill also for a command that the user runs. Obey the rules in the skill `writing-for-agents`.
