---
name: tdd
description: Test-driven development. Use when the user asks to build features or fix bugs test-first, speaks about "red-green-refactor", or asks for integration tests.
user-invocable: false
---

# Test-driven development

Test-driven development (TDD) is the red → green loop. This skill tells you how to get tests of value from that loop. It explains what a good test is, where tests go, the anti-patterns and the rules of the loop. Each section applies to each cycle. Read them before the loop and during the loop, not after it.

If `GLOSSARY.md` exists, read it. Then the names of your tests and interfaces agree with the language of the project. Obey the ADRs for the area that you change.

## What a good test is

A test examines behavior through a public interface. It does not examine the details of the implementation. All the code can change, but the tests stay the same. A good test reads like a specification. "user can checkout with valid cart" tells you exactly what the system can do. Such a test continues to pass after a refactor, because it does not know the internal structure.

See [tests.md](tests.md) for examples, and [mocking.md](mocking.md) for the rules about mocks.

## Seams: where tests go

A **seam** is the public interface where you test. There you see the behavior from the outside. Tests are at seams, and never at internal parts.

**Test only at seams that the user agreed to.** Before you write a test, write the list of seams and ask the user to agree. Do not write a test at a seam that the user did not agree to. You cannot test everything. An early agreement puts the tests on the critical paths and the complex logic, and not on each small case.

Ask: "What is the public interface, and which seams must we test?" For each seam, tell in one line what it finds and what it does not find.

Sometimes the interface itself is the question: how deep the module is, where the seam is, or what the interface shows. Then call the Skill tool with "nib:codebase-design" for the correct terms. It defines module, interface, depth, seam, adapter, leverage and locality. It is a reference, not a separate task.

## Anti-patterns

- **Implementation-coupled**: the test mocks internal parts, tests private methods, or uses a different path to see the result. An example is a query to the database in place of a call to the interface. The sign: the test fails after a refactor, but the behavior did not change.
- **Tautological**: the test calculates the expected value in the same way as the code. Examples are `expect(add(a, b)).toBe(a + b)`, a snapshot that you made in the same way, or a constant that is compared with itself. Such a test always passes, and it can never find a mistake. Get the expected value from an independent source: a value that you know is correct, a worked example, or the specification.
- **Horizontal slices**: you write all the tests first, and then all the code. Such tests examine _imagined_ behavior. They test the _shape_ of things, and not the behavior that the user sees. They do not find real changes, and you decide the structure of the tests before you understand the code. Work in **vertical slices**: one test → one implementation → again. Each test is a **tracer bullet** that uses what you learned from the last cycle.

## Rules of the loop

- **Red before green.** First, write the test that fails. Then write only the code that makes it pass. Do not think about later tests, and do not add features that nobody asked for.
- **One slice at a time.** Each cycle has one seam, one test and one minimum implementation.
- **A refactor is not part of the loop.** It belongs to the review (see the skill `code-review`), and not to the red → green cycle.
