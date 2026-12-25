---
name: design
description: "Step 1: settle what to build and the decisions behind it."
disable-model-invocation: true
---

Call the Skill tool twice, for "nib:grilling" and "nib:domain-modeling".

**Design** the work: grill out what is being built, why, and every decision that is costly to reverse.

A decision that building will answer faster than talking (cheap to reverse, or resting on something nobody can know until code exists) gets **parked**: recommend parking it, and on a yes it becomes an open question. A parked question is a visited branch of the design tree.

A decision that is costly to reverse and that talking cannot settle (does this state model hold, what should this page look like) gets an **experiment**: recommend that the user runs `/nib:experiment <question>` in a separate session and brings its verdict back here. Until the verdict arrives the decision is an unsettled prerequisite, so ask the rest of the frontier meanwhile.

The design is done when the frontier is empty and the user can name the thinnest end-to-end slice worth building first. Close by listing the parked questions, then point the user to `/nib:outline`, run in this same session so it writes from this conversation.
