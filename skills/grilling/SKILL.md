---
name: grilling
description: Grill the user about a plan, a decision or an idea. Use when the user asks you to test their thinking, or uses a phrase with the word 'grill'.
user-invocable: false
---

To **grill** is to ask the user questions until you and the user understand the plan in the same way. Do not stop early. Make a **design tree** of the plan. Each decision has branches, and these are the decisions that come from it.

Go through the tree in **rounds**. The **frontier** contains each decision whose prerequisites have an answer. These are the questions that you can ask _now_, without a guess about other answers. Ask all the questions of the frontier in one round. Give each question a number and a recommended answer. Then wait for the answers of the user before the next round.

If the harness has a question dialog, use it for the round (`AskUserQuestion` in Claude Code). Use one dialog question for each decision, with your recommended answer as the first option. Write all the facts for the decision into the question. If the frontier is too large for one dialog, continue in the next dialog. This is the same round.

If there is no question dialog, use this format for a round:

```
❓ **Q1** - **<question title>**: <the question, in one or more paragraphs, with the possible answers>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <the question, in one or more paragraphs, with the possible answers>

➡️ <your recommended answer>
```

Write each question so that "yes" accepts your recommended answer.

The answers of each round change the tree. They open the questions that had to wait for them. Find the new frontier, and ask the next round. If a question uses the answer to a different question of this round, ask it in a _later_ round.

You find the _facts_, never the user. If a question of the frontier must have a fact from the environment (the files, the tools and more), start a subagent with an empty context window to find it. Do not ask the user for a fact that you can find yourself.

Do not wait for the subagent. Its task is a prerequisite without an answer, so only the questions that use its result must wait. Ask the other questions of the frontier now.

The user makes the _decisions_. Give each decision to the user, and wait.

A fact about external technology (what a library, an API or a service can do) must come from its **primary source**. This is the official documentation, the source code or the specification. Name the source in the question that uses the fact, and in each ADR that records the decision.

The session is complete when these three conditions are true:

- The frontier is empty.
- You went through each branch of the design tree.
- There is no silent assumption.

Do not start the work until the user agrees that you understand the plan in the same way.
