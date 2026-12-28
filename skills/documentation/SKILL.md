---
name: documentation
description: "Optional: write or update the architecture and testing documents, and the user stories."
disable-model-invocation: true
---

# Documentation

Make the documents that describe this repository true to its code. This works on any repository, also one that uses no other nib command.

Take the documents the user names, or else all three. Call the Skill tool for each, in this order, and do what it says:

1. "nib:architecture" for `docs/architecture.md`, with its architecture and security diagrams.
2. "nib:testing" for `docs/testing.md`, with its diagram.
3. "nib:stories" for the user stories: issues or a document, depending on the issue tracker. Look also for what users can do that no story describes, and add it.

A document that exists is checked in full against the code, line by line, and corrected. Leave out a document that would have nothing to say, such as the testing document of a repository without tests, and tell the user.

The documents follow the code: when the two disagree, change the document. Keep what is marked planned as planned, unless the code now has it.

## Finish

Commit the documents and their diagrams and nothing else, on the current branch.

Then tell the user which documents you wrote or changed, and what you found on the way that they should know but the documents leave out: security holes, behaviour nobody tests, code that contradicts an ADR.
