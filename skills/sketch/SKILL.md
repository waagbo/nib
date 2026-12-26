---
name: sketch
description: "Step 1: decide what to build, with questions from the agent."
disable-model-invocation: true
---

Call the Skill tool two times, for "nib:grilling" and "nib:domain-modeling".

**Sketch** the work: grill the user about what to build, why, and each decision that is expensive to reverse.

**Security** is always a branch of the design tree. It has these questions: who can do what, how do they prove who they are, and which data is sensitive? If the work does not change these things, close the branch without a question.

**Park** a decision when the build will answer it faster than a discussion. Such a decision is cheap to reverse, or it uses a fact that nobody can know before the code exists. Recommend to park it. If the user agrees, it becomes an open question. A parked question is a completed branch of the design tree.

Some decisions are expensive to reverse, and a discussion cannot answer them. Examples are "Is this state model correct?" and "What is the best layout for this page?" Such a decision gets an **experiment**. Recommend that the user runs `/nib:experiment <question>` in a separate session, and gives you its verdict here. Until you have the verdict, the decision is a prerequisite without an answer. In the meantime, ask the other questions of the frontier.

The sketch is complete when the frontier is empty and the user can name the first slice. This is the thinnest slice from end to end that has value. At the end, list the parked questions. Then tell the user to run `/nib:outline` in this same session, because it uses this conversation.
