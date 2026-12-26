---
name: writing-for-agents
description: How to write documents for agents. Use when you make or edit skills, or change AGENTS.md or CLAUDE.md.
user-invocable: false
---

This is the reference for all documents that an agent reads: a skill, an `AGENTS.md` / `CLAUDE.md`, or a document that a pointer refers to. The package is different for each, but the rules for the text are the same. They make the document **predictable**: the agent does the same _process_ in each run, although the output can be different.

If the document is a skill, read [`SKILL-MECHANICS.md`](SKILL-MECHANICS.md) also. It explains the frontmatter, the type of invocation and router skills.

Call the Skill tool with "nib:technical-english", and write the document in that language. The rules below come first when the two do not agree.

## Context pointers

A **context pointer** is a reference in the context of the agent. It names material that is not in the context, and it tells when to get that material. The description of a skill is a context pointer. A line in `AGENTS.md` that names a document is the same thing.

The _words_ of the pointer decide when the agent gets the material, and how reliably. The target does not decide this. If the agent must have the material but the words of the pointer are weak, the runs will be different. This is a bug. First, make the words exact. Put the material into the document only if that does not help.

A pointer does two jobs. It tells what the material is, and it lists the **branches** that make it necessary. A branch is a separate case that the document handles, so different runs use different branches. The words of a pointer that is always in the context have a cost in each turn. Thus remove unnecessary words from a pointer more strictly than from the body:

- **Put the leading word first.** In a pointer, this word makes the agent get the material.
- **Write one trigger for each branch.** Synonyms for one branch are the same branch, written two times. Join them, and keep only the branches that are really different.
- **In the pointer, do not tell again what the body already tells.**

## The two loads

Each document and each pointer that you add has one of two costs:

- **Context load** is the cost for the context window of the agent. A line in `AGENTS.md`, or the description of a skill, is in the context in each turn. It uses tokens and attention, also when nothing uses it.
- **Cognitive load** is the cost for the person: which documents exist, and when to use each one. The person is the index. Do not try to remove all of this cost, because it is the price of human control. Keep it where the judgment of a person is important, and remove it in other places.

Material behind a pointer has no context load, but the line of the pointer has a load. Material without a pointer has only cognitive load.

## The information hierarchy

A document has two types of content. **Steps** are the actions of the agent, in sequence. **Reference** is definitions, rules and facts that the agent reads when they are necessary. You can mix the two types freely. A document can have only steps (a recipe), only reference (the rules of a review, or this skill), or the two together.

The most important decision is where each part goes on the **information hierarchy**. This is a ladder. The position of a part shows how quickly the agent must have it:

1. **A step in the file** is the first level: what the agent does, in sequence.
2. **Reference in the file** is what the agent reads when it is necessary. It is frequently a flat list of equal items, such as all the rules of a review. This is a good structure, not a smell.
3. **Disclosed reference** is in a separate file. A context pointer refers to it, and the agent reads it only when the pointer applies. It can be a file in the same folder. It can also be an external file that each document can refer to.

If you move too little down the ladder, the top becomes too large. If you move too much, you hide material that the agent must have. The full decision is the balance between the two.

**Progressive disclosure** is the move down the ladder: out of the main file and behind a pointer. Then the top stays easy to read. Its primary purpose is not to save tokens, but to protect the hierarchy. The branches give the best test. Keep in the file what each branch uses, and move behind a pointer what only some branches use. If a document has steps, too much reference in the file hides them. Then it is a matter of luck if the agent obeys them.

**Co-location** is the related rule in one file. The ladder decides _how far down_ a part goes. Co-location decides _what is adjacent to it_. Keep the definition, the rules and the exceptions of a concept below one heading. Then the agent reads them together. This is the test: the document must read like documentation that was written for the agent.

This is different from duplication. Duplication gives one meaning in two places. Without co-location, one meaning is in many small parts.

**Sprawl** is the failure here: a document that is too long, although each line is correct and there are no copies. The agent gives less attention to each line, and you must keep more lines correct. The ladder is the solution. Move reference behind pointers, and divide by branch or by sequence. Then each path contains only what it uses.

## Steps and completion criteria

Each step ends with a **completion criterion**. This is the condition that tells the agent that the work is done. Two properties make it strong:

- **Clarity**: can the agent see the difference between done and not done? A criterion that is not clear ("you understand the topic") causes **premature completion**. The agent stops the step before it is really done, because its attention goes to the end. The steps that come later (the **post-completion steps**) pull the agent forward, and a clear criterion holds it. Do these two things, in this sequence:
  1. **Make the criterion exact.** This is cheap, and it changes only one place.
  2. If you cannot make it exact _and_ you saw the agent hurry, divide the sequence to hide the later steps. This works only with a real limit of the context, such as a new session or a subagent. A call in the same context hides nothing.
- **Demand**: how much work the criterion asks for. "There is a line for each changed model" causes complete work. "Write a list of changes" does not. Demand causes **legwork**, the examination that the agent does in a step. The words cause it, and it is not a separate step. Demand also applies to reference: "you applied each rule" is as strong as "you did each step". Thus a document with only reference can also ask for complete work.

The best criteria are easy to examine, and they include all the items.

## When to divide a document

When you divide one document into two, you increase one of the two loads. Thus divide it only when you get something for that cost:

- **By sequence**: divide a set of steps when the later steps make the agent hurry through the current one. If the agent cannot see the later steps, it does more legwork on the current step. The opposite is also true. If you join two sequences, each step can see more later steps, and this can cause premature completion.
- **By invocation**: this applies only to skills. See [`SKILL-MECHANICS.md`](SKILL-MECHANICS.md).

## Leading words

A **leading word** is a short concept that the model knows from its training. The agent thinks with it while it uses the document. Examples are _lesson_, _fog of war_ and _tracer bullets_. Use the word again and again as one word, and never as a sentence. Thus it gets its definition from all its uses. It controls much behavior with very few tokens, because the model already knows it.

You can also make your own word, if you give a clear definition. But the model does not know that word, so you pay for the definition with tokens. Look for an existing word first.

A leading word works in two places:

- **In the body, it controls the work.** The agent does the same thing each time it reads the word. In flat reference, the word directs its attention to one type of thing.
- **In a pointer, it controls the invocation.** When your prompts, your documents and your code use the same word, the agent connects the word to the material. Then it finds the material more reliably.

Look for places where a leading word can replace a longer text. Examples are three words that occur together in three places, or a pointer that uses a full sentence for one idea:

- "fast, deterministic, low-overhead" → _tight_ (a _tight_ loop).
- "a loop you believe in" → _red_. This changes a condition that is not clear into one that you can see: the loop goes _red_ on the bug, or it does not.

This has two advantages: fewer tokens, and a clearer word for the agent to think with. Assume that each document contains such places, and find them.

**Negation** is the related failure. A text that tells the agent what not to do puts that behavior into the context. This makes the behavior _more_ probable, not less. If you read _"Do not think of an elephant"_, you think of an elephant. The word "not" is weak, and the concept is strong. Thus write the **positive** instruction. Tell the agent what to do ("write comments of one line"), and do not name the incorrect behavior. Use a prohibition only as a hard limit that you cannot write as a positive instruction. Also then, write what to do instead.

## How to make a document shorter

- Keep each meaning in one place, the **single source of truth**. Then one edit changes the behavior.
- Remove **duplication**. Duplication gives the same meaning in more than one place. It costs work and tokens, and it makes the meaning look more important than it is. A leading word is the opposite: it repeats a word on purpose, and never the meaning.
- Do not repeat the **environment**. It is also a source of truth: the scripts in `package.json`, the configuration files, the folder structure and the output of `--help`. A document that repeats it is a **cache**, a copy of something that the agent can find. A cache is worth its load only when it is expensive to find the fact.
- Write what the agent cannot find: a convention that nobody wrote down, the reason for a decision, or a problem that no configuration shows. Do not write what one file or one command shows. That information is always correct in the environment.
- Examine the **relevance** of each line: does it still have an effect on what the document does? There are three causes for a line without relevance. The line never helped the task, only some branches use it, or the behavior that it describes changed. It is easier to keep a short document relevant.
- Do not wait with this work. If nobody removes lines, the document collects **sediment**: old layers that stay because it feels safe to add and dangerous to remove.
- Look for **no-ops**, one sentence at a time. A no-op is an instruction that the model obeys without the text. It has a cost and no effect. This is the test: does the sentence change the behavior, compared with the default? The answer depends on the model, and not on the reader. If two persons do not agree, they must run the document and look at the result.
- Delete the full sentence if it is a no-op. Do not only remove some words.
- Use the same test for leading words. A weak word (_be thorough_) is a no-op when the agent is already almost thorough. Then use a stronger word (_relentless_), and not a different technique.
