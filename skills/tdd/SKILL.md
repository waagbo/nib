---
name: tdd
description: Test-driven development. Use when the user wants to build features or fix bugs test-first, mentions "red-green-refactor", or wants integration tests.
user-invocable: false
---

# Test-Driven Development

TDD is the red → green loop. This skill is the reference that makes that loop produce tests worth keeping: what a good test is, where tests go, the anti-patterns, and the rules of the loop. Every section applies on every cycle: consult them before and during the loop, not after.

When exploring the codebase, read `GLOSSARY.md` (if it exists) so test names and interface vocabulary match the project's domain language, and respect ADRs in the area you're touching.

## What a good test is

Tests verify behavior through public interfaces, not implementation details. Code can change entirely; tests shouldn't. A good test reads like a specification: "user can checkout with valid cart" tells you exactly what capability exists, and it survives refactors because it doesn't care about internal structure.

See [tests.md](tests.md) for examples and [mocking.md](mocking.md) for mocking guidelines.

## Seams: where tests go

A **seam** is the public boundary you test at: the interface where you observe behavior without reaching inside. Tests live at seams, never against internals.

**Test only at pre-agreed seams.** Before writing any test, write down the seams under test and confirm them with the user. No test is written at an unconfirmed seam. You can't test everything, so agreeing the seams up front is how testing effort lands on the critical paths and complex logic instead of every edge case.

Ask: "What's the public interface, and which seams should we test?" Give each proposed seam a one-line note on what it catches and what it misses.

## Screens that save

Build every screen that saves something by one design, **lock while saving**, unless the project already has its own:

- A form holds its own input. From the press on Save until the answer it is locked: it stays open, takes no input, and its buttons are off. So nothing can be typed, closed, moved or deleted in between, and one test that the form is locked covers all of that.
- Every change goes through one function. It sends the change and loads the screen's data again, also after a failure. Then the form unlocks, with its input still there when the save failed.
- Only a drag shows its result before the answer. Delete buttons are off until it is saved.

## The test list

"Only enough code to pass it" also leaves out whatever nobody thought to test. So write a **test list** before the first test: one line for each behavior you will prove.

When you build a slice of an outline, its acceptance criteria are the list: the plan has been through the groups below already. Prove those criteria, and go on to the loop.

For any other task, start with what it names. Then go through three groups and add what a careful developer builds without being told:

- **Security**: who may not do this, and what every answer of a web server carries to protect its reader, such as security headers.
- **Data layer**: the database, or any other service the code calls, is down at the start, drops in the middle of a change, never answers, or answers with an error. Each time the system keeps running, half-writes nothing, tells whoever is waiting, and works again by itself. Two people changing the same thing at once belongs here too.
- **Usability**: each screen says when it is loading, empty or failed, and works with the keyboard and on a phone. User input, like typed text or form selections, is never lost without asking: not when a save is slow or fails, not when the user leaves, and not when someone else has deleted the thing. The screen asks before something that cannot be undone.

Each line has **one fault at a time**. Two at once, such as a lost reply and a deletion before the data is loaded again, are a gap to name to the user.

Show the list, then start without waiting for an answer, unless a seam still has to be agreed. A group that the task does not touch gets one line that says why.

A feature or a limit that the task does not name stays off the list. Mention it to the user instead.

## Anti-patterns

- **Implementation-coupled**: mocks internal collaborators, tests private methods, or verifies through a side channel (querying the database instead of using the interface). The tell: the test breaks when you refactor but behavior hasn't changed.
- **Tautological**: the assertion recomputes the expected value the way the code does (`expect(add(a, b)).toBe(a + b)`, a snapshot derived by hand the same way, a constant asserted equal to itself), so it passes by construction and can never disagree with the code. Expected values must come from an independent source of truth: a known-good literal, a worked example, the spec.
- **Horizontal slicing**: writing all tests first, then all implementation. Bulk tests verify _imagined_ behavior: you test the _shape_ of things rather than user-facing behavior, the tests go insensitive to real changes, and you commit to test structure before understanding the implementation. Work in **vertical slices** instead: one test → one implementation → repeat, each test a **tracer bullet** that responds to what the last cycle taught you.

## Rules of the loop

- **Red before green.** Write the failing test first, then only enough code to pass it. Don't anticipate future tests or add speculative features.
- **One slice at a time.** One seam, one test, one minimal implementation per cycle.
- **Prove shared code once.** When every form saves through the same component, the tests of one form show the lock, the failed save and the lost answer for all of them. The next form gets tests for what only it does.
- **Refactoring is not part of the loop.** It belongs to the review stage (see the `code-review` skill), not the red → green implementation cycle.
