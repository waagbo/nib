# Domain documents

How the skills use the documents of this repository when they examine the code.

## Read these files before you examine the code

- **`GLOSSARY.md`** at the root of the repository.
- **`GLOSSARY-MAP.md`** at the root, if it exists. It points to one `GLOSSARY.md` for each context. Read each one that applies to the topic.
- **`docs/architecture.md`**: the parts of the system, how they work together, and the security of the system.
- **`docs/testing.md`**: the test types, how to run them, the behavior that they test and the behavior that they do not test.
- **`docs/user-stories.md`**: what users can do, what is built, and which tests examine it. Work on `US-3` starts from that story.
- **`docs/adr/`**: read the ADRs for the area that you will change. If there are multiple contexts, read also `src/<context>/docs/adr/` for the decisions of that context.

If one of these files does not exist, **continue and do not tell the user**. Do not propose to make it. The skills make these files when they are necessary:

- `domain-modeling`, which `/nib:sketch` uses, makes the glossary and the ADRs when a term or a decision becomes clear.
- `/nib:outline` makes the architecture files when a feature changes the structure or its security.
- `/nib:implement` makes the testing file with the first test.
- `/nib:user-story` makes the user stories.

## File structure

A repository with a single context (the usual case):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

A repository with multiple contexts (`GLOSSARY-MAP.md` is at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← decisions for the full system
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← decisions for this context
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## Use the words of the glossary

When you name a domain concept, use the term from `GLOSSARY.md`. This applies to an issue title, a proposal, a hypothesis and a test name. Do not use a word that the glossary tells you to avoid.

If the glossary does not contain the concept, there are two possible causes. You use a word that the project does not use, so think again. Or the glossary has a gap, so record it for `/nib:sketch`.

## Write in Simplified Technical English

Write the documentation of this project in Simplified Technical English (ASD-STE100): the README, the files in `docs/`, the glossary, the ADRs, the issues and the pull requests. The skill `nib:technical-english` has the rules. Its most important rules are:

- An instruction has a maximum of 20 words, and all other sentences have a maximum of 25 words.
- Use the active voice, simple tenses, and one word for one thing.
- Do not use contractions or semicolons.

## Tell the user about ADR conflicts

If your result does not agree with an ADR, tell the user clearly:

> _This does not agree with ADR-0007 (event-sourced orders). It is possibly a good idea to change that decision, because…_
