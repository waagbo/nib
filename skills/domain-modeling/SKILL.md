---
name: domain-modeling
description: Build and improve the domain model of a project. Use when you speak about the terms of the project, write or edit a GLOSSARY.md, or record or edit an ADR.
user-invocable: false
---

# Domain model

Build and improve the domain model of the project while you design. This is _active_ work. You question the terms, make examples of unusual cases, and write the glossary and the decisions immediately. If you only _read_ `GLOSSARY.md` for its words, do not use this skill. Use it when you change the model.

Call the Skill tool with "nib:technical-english" before you write. The glossary and the ADRs use that language.

## File structure

Most repositories have a single context:

```
/
├── GLOSSARY.md
├── docs/
│   └── adr/
│       ├── 0001-event-sourced-orders.md
│       └── 0002-postgres-for-write-model.md
└── src/
```

If there is a `GLOSSARY-MAP.md` at the root, the repository has multiple contexts. The map shows where each context is:

```
/
├── GLOSSARY-MAP.md
├── docs/
│   └── adr/                          ← decisions for the full system
├── src/
│   ├── ordering/
│   │   ├── GLOSSARY.md
│   │   └── docs/adr/                 ← decisions for this context
│   └── billing/
│       ├── GLOSSARY.md
│       └── docs/adr/
```

Make a file only when you have something to write. Make `GLOSSARY.md` when the first term has one clear meaning. Make `docs/adr/` when the first ADR is necessary.

## During the session

### Compare the words with the glossary

If the user uses a term that does not agree with `GLOSSARY.md`, tell them immediately. "Your glossary defines 'cancellation' as X, but I think that you mean Y. Which one is correct?"

### Make terms exact

If a term is not clear or has more than one meaning, propose one exact term. "You say 'account'. Do you mean the Customer or the User? These are different things."

### Use concrete examples

When you speak about the relations between domain concepts, test them with specific examples. Make examples of unusual cases. Then the user must tell exactly where one concept stops and the next one starts.

### Compare the words with the code

When the user tells how something works, read the code and compare. If the two do not agree, tell the user: "Your code cancels full Orders, but you said that a partial cancellation is possible. Which one is correct?"

### Update GLOSSARY.md immediately

When a term has one clear meaning, update `GLOSSARY.md` immediately. Do not collect the changes for later. Use the format in [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md).

`GLOSSARY.md` does not contain implementation details. It is not a specification, a set of notes or a list of implementation decisions. It is only a glossary.

### Offer an ADR only when it is necessary

Offer to write an ADR only when these three conditions are true:

1. **Difficult to reverse**: it is expensive to change the decision later.
2. **Not expected**: a later reader will ask, "Why did they do it this way?"
3. **The result of a real comparison**: there were real alternatives, and you selected one for specific reasons.

If one of the three is not true, do not write an ADR. Use the format in [ADR-FORMAT.md](./ADR-FORMAT.md).
