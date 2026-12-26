---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
user-invocable: false
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled. Sort it into two kinds before you speak:

- A **question** is a decision only the user can make. The answer rests on something they know and you cannot look up, or a wrong answer is costly to undo and a sensible person could well pick another one.
- An **assumption** is every other decision. Make it yourself, with the answer you would have recommended, and list it for the user to correct.

Of two answers that both serve the plan, assume the one that builds less. A **limit** on how much people may do, such as sign-ups an hour or boards per user, also stops people who mean no harm. Leave it out, or ask for it as a question: say who would run into it, and plan its number as a setting.

An assumption settles at once, so follow the branches that hang on it in the same round. A round holds five questions at most: with more, sort again, because assumptions are hiding among them.

A round has two parts: the numbered questions, each with your recommended answer, then the list of assumptions. Wait for the user's answers to both before the next round.

**Questions** go through the harness's question dialog when it has one (`AskUserQuestion` in Claude Code): one dialog question per decision, your recommended answer as the first option. A dialog can hide the message above it and runs its lines together, so the question itself holds everything the user needs to decide, in three sentences at most. Questions that do not fit in one dialog go in the next, still the same round.

**Assumptions** go in an ordinary message that ends your turn, after the dialog's answers and adjusted to them. A dialog would turn the list into one block of text. The user has to find the wrong one at a glance:

- Group them under short headings by topic, with access, data and money first.
- Give each decision a line of its own, 20 words at most. A line that holds two decisions becomes two lines.
- Put a price on a line of its own below: what the user loses or pays. "No password reset" has the price "a forgotten password locks the account".
- Show 15 at most, the ones the user is likeliest to correct. Leave out a technical detail that nobody using the result would notice, such as the flags of a cookie: the plan names it later. Leave out what is no decision: that something stays as it is, or how you keep your own notes.

Format the round like so, without the questions when a dialog already asked them:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

☑️ **I assume this. Tell me which ones are wrong, or say "yes to all".**

**<topic>**

- **A1 <decision>**: <your answer>
- **A2 <decision>**: <your answer>
  - Price: <what the user loses or pays>

**<topic>**

- **A3 <decision>**: <your answer>
```

Word each question so "yes" accepts your recommended answer. "Yes to all" accepts the round, its assumptions included.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. A corrected assumption reopens whatever you hung on it. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. Don't block on it: a running exploration is an unsettled prerequisite, so only the questions downstream of it wait for the sub-agent to report; ask the rest of the frontier now. The _decisions_ are the user's: show them every one that people will notice, as a question or as an assumption.

A fact about outside technology (what a library, API, or service can do) comes from its **primary source**: the official docs, the source code, or the spec. Cite the source in the question the fact feeds and in any ADR that records the decision.

The session is done when the frontier is empty: every branch of the design tree visited, every noticeable assumption shown. The user's yes to the round that empties it confirms the shared understanding. Act on it only after that yes.
