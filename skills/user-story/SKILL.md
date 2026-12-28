---
name: user-story
description: "Vibe Step 1: write a user story and post it as an issue."
disable-model-invocation: true
---

# User story

Write one **user story** with the user, and publish it as the issue that `/nib:vibe` builds. The builder asks nothing, so the story is all it gets: a rule the story states gets built, and what it leaves out is forgotten.

The issue tracker and triage label vocabulary should have been provided to you. If not, tell the user to run `/nib:setup` in the same session.

## 1. Read

Find what is settled already, in `GLOSSARY.md`, `docs/architecture.md`, `docs/testing.md`, the ADRs, and the code the feature touches. The story points to these documents and repeats none of them.

## 2. Settle the rules

Call the Skill tool with "nib:grilling", and grill out the rules of the feature. These branches are the ones a builder forgets when the story is silent, so visit each one the feature touches:

- **Access**: who may do what, what everyone else sees, and how people prove who they are.
- **Audit**: which actions are recorded, who can read the record, and how long it is kept. This is one question, never an assumption, because only the user knows what they must be able to prove later. Recommend none when nobody has to answer for what happened.
- **Limits**: how long a text can be, how many tries a login gets. Every limit has its number.
- **Changes that meet**: two people change the same thing, or one deletes what the other has open.
- **Connections**: the database or another service is down at the start, drops out halfway, or never answers.
- **Screens**: what they show while they load, when they are empty and when a request fails, what happens to input that is not saved, and how they work on a phone and with the keyboard.

## 3. Write the story

Write it from the template below, in the glossary's words. One rule per line, stated so that a test can prove it: "Card titles have up to 200 characters".

Show the whole story, and ask one question: post it as an issue, or what should change? Name the place in the question, such as "GitHub Issues of `<owner>/<repository>`" or the path of the file, because the user may not know where stories go. Iterate until the user approves.

## 4. Publish

Publish it to the issue tracker, titled `Story: <feature>`, with the labels `enhancement` and `ready-for-agent`. Keep passwords, keys and personal data out of it.

Commit a local issue and nothing else, on the current branch: `/nib:vibe` builds in a worktree, which holds only what is committed.

Give the user the issue's reference, and end with this line:

> Next step: Run `/nib:vibe <reference>` in a new fresh session.

<story-template>

## Story

A summary of the feature in one short paragraph: who it is for, what they can do once it is built, and why that matters to them.

## Functional Requirements

The words of this domain are explained in `GLOSSARY.md`. (Leave this line out when the glossary has nothing on the feature.)

### <Topic, such as "Boards and members">

- <A rule that someone using the feature would notice.>

### What to build first

<The thinnest path through the feature that someone can try: "Sign up, create a board, add a card, and find it there after a reload.">

### Not in this version

<What a builder might add, and should leave out.>

## Technical Requirements

The structure of the system is in `docs/architecture.md`, and its tests are in `docs/testing.md`. (Name the documents that exist, and the ADRs that bear on the feature.)

### <Topic, such as "Technology", "Login and security" or "API">

- <A decision the builder cannot read from the code or from those documents. In a new repository that is all of them: runtime, data store, libraries, test tools, and the commands that install, build and start it.>

</story-template>
