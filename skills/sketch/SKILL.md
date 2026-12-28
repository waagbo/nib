---
name: sketch
description: "Step 1: grill out what to build."
disable-model-invocation: true
---

Call the Skill tool twice, for "nib:grilling" and "nib:domain-modeling".

**Sketch** the work: grill out what is being built, why, and every decision that is costly to reverse.

**Security** is always a branch of the design tree: who may do what, how they prove who they are, which data is sensitive, and what must be recorded for an **audit**. When the work changes none of it, close the branch without a question.

The audit is one question, never an assumption, because only the user knows what they must be able to prove later: which actions are recorded, who can read the record, and how long it is kept. Recommend none when nobody has to answer for what happened.

A decision that building will answer faster than talking (cheap to reverse, or resting on something nobody can know until code exists) gets **parked**: list it among the assumptions as parked, and it becomes an open question. A parked question is a visited branch of the design tree.

A decision that is costly to reverse and that talking cannot settle (does this state model hold, what should this page look like) gets an **experiment**: recommend that the user runs `/nib:experiment <question>` in a new fresh session and brings its verdict back here. Until the verdict arrives the decision is an unsettled prerequisite, so ask the rest of the frontier meanwhile.

The thinnest end-to-end slice worth building first is an assumption too. The sketch is done when the frontier is empty and that slice is agreed. Close by listing the parked questions, and end with this line, because the outline is written from this conversation:

> Next step: Run `/nib:outline` in the same session.
