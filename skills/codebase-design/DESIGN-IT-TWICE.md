# Design it two times

Use this procedure when the user asks for different interfaces for a group of modules. Subagents make the designs in parallel. The idea comes from "Design It Twice" (Ousterhout): your first idea is probably not the best one.

It uses the terms in [SKILL.md](SKILL.md): **module**, **interface**, **seam**, **adapter**, **leverage**.

## Process

### 1. Explain the problem

Before you start the subagents, explain the problem to the user:

- The limits that each new interface must satisfy
- The dependencies that it uses, and their categories (see [DEEPENING.md](DEEPENING.md))
- A short example in code that makes the limits clear. It is not a proposal.

Show this to the user, and go immediately to step 2. The user reads and thinks while the subagents work.

### 2. Start the subagents

Start three or more subagents in parallel, each with an empty context window. Each one must make a **very different** interface for the deep module.

Give each subagent its own technical brief: the file paths, the connections between the modules, the category of the dependencies from [DEEPENING.md](DEEPENING.md), and what is behind the seam. The brief is separate from the explanation for the user in step 1. Give each subagent a different design rule:

- Agent 1: "Make the interface as small as possible, with a maximum of 1–3 functions. Give each function as much leverage as possible."
- Agent 2: "Make the interface as flexible as possible. Support many uses and extensions."
- Agent 3: "Make the interface best for the most frequent caller. The usual case must be very easy."
- Agent 4 (if it applies): "Use ports and adapters for the dependencies on the other side of a seam."

Include the terms from [SKILL.md](SKILL.md) and from GLOSSARY.md in each brief. Then each subagent uses the same words for the architecture and for the domain.

Each subagent gives these results:

1. The interface: types, methods and parameters, and also the invariants, the sequence of calls and the errors
2. An example that shows how a caller uses it
3. What the implementation hides behind the seam
4. How it handles dependencies, and its adapters (see [DEEPENING.md](DEEPENING.md))
5. The advantages and disadvantages: where the leverage is high, and where it is low

### 3. Show and compare the designs

Show the designs one after the other, so that the user can understand each one. Then compare them in words. Compare their **depth** (the leverage at the interface), their **locality** (where changes occur) and the **location of the seam**.

Then give your own recommendation: which design is the best, and why. If parts from different designs work well together, propose a mixed design. Give one clear opinion, because the user asks for a recommendation and not for a list.
