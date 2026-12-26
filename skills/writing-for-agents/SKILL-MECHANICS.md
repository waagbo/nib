# Skill mechanics

This file is the branch of [`writing-for-agents`](SKILL.md) for skills. It tells what is different when the document is a skill: the frontmatter, the type of invocation, and router skills. All the other rules are in `SKILL.md`.

## Invocation

There are two types, and each has one of the two loads:

- A **model-invoked** skill has a `description` for the agent. Thus the agent can start the skill itself, and other skills can call it. You can also type its name, because this type always _includes_ the user. The description is the primary context pointer of the skill, and it is always in the context. Thus the skill has a permanent context load, and the agent can always find it. If all its content is reference, more than one skill can call it. Then the shared reference is in one place.
  - Do not set `disable-model-invocation`. Write a description for the model that contains the triggers for each branch. The rules for pointers in `SKILL.md` apply to it.
- A **user-invoked** skill has no description that the agent can see. Only a person who types its name can start it, and no other skill can call it. It has no context load, but it has cognitive load: you are the index, and you must remember that the skill exists.
  - Set `disable-model-invocation: true`. The `description` is then for people: a summary of one line, without a list of triggers.

Use a model-invoked skill only when the agent or a different skill must find it. If only a person starts the skill, make it user-invoked. Then it has no context load.

Two user-invoked skills sometimes use the same reference. It cannot be in one of them, because they cannot call each other. Put it into a usual file that is not part of a skill. Each skill can refer to that file.

## When to divide by invocation

`SKILL.md` tells when to divide by sequence. Divide by invocation in these two cases:

- You have a separate leading word that must start the new skill. It must be a word that you really use in your prompts.
- A different skill must call the new skill.

The new description is always in the context, so it has a context load. Make sure that the independent skill is worth that cost.

## Router skills

You can have more user-invoked skills than you can remember. The solution for this cognitive load is a **router skill**. It is one user-invoked skill that names the others and tells when to use each one. Then the person must remember only one skill. The router can only tell the person which skill to use. It cannot start the other skills, because they have no description that an agent can see.
