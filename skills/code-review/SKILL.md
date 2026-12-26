---
name: code-review
description: "Review the changes since a fixed point (a commit, a branch, a tag or a merge-base) on two axes. Standards: does the code obey the written coding standards of this repository? Specification: does the code do what the issue or the specification asks for? Two subagents do the reviews in parallel. Use when the user asks for a review of a branch, a PR or changes in progress, or asks to \"review since X\"."
user-invocable: false
---

Review the diff between `HEAD` and a fixed point that the user gives, on two axes:

- **Standards**: does the code obey the written coding standards of this repository?
- **Specification**: does the code do what the issue or the specification asks for?

One **subagent** does each axis, and the two subagents run in parallel. Thus one review has no effect on the other. Then this skill puts their results together. Start each subagent with an empty context window.

You must know the issue tracker. If you do not know it, tell the user to run `/nib:setup`.

## Process

### 1. Set the fixed point

The fixed point is what the user gave: a commit SHA, a branch name, a tag, `main`, `HEAD~5` or similar. If the user gave none, ask for it.

Record the diff command: `git diff <fixed-point>...HEAD`. The three dots compare with the merge-base. Record also the list of commits: `git log <fixed-point>..HEAD --oneline`.

Make sure that the fixed point exists (`git rev-parse <fixed-point>`) and that the diff is not empty. If the reference is incorrect or the diff is empty, stop here and tell the user.

### 2. Find the specification

Look for the specification in this sequence:

1. The specification that the caller gave: a slice, an issue or a path.
2. The issues that the commit messages refer to (`#123`, `Closes #45`). Get them as the document of the issue tracker tells you.
3. A specification file in `docs/`, `specs/`, `journal/` or `.scratch/` that agrees with the name of the branch or the feature.
4. If you find nothing, ask the user for the specification. If there is none, do not start the **Specification** subagent, and report "no specification available".

If the specification is an outline, find which slices the diff builds. Review only those slices. The other slices are later work, not missing requirements.

### 3. Find the standards

Search the repository for each file that tells how to write code. If `CODING_STANDARDS.md` or `CONTRIBUTING.md` exists, it must be on the list.

The Standards axis also always uses the **smell baseline** below. This is a fixed set of code smells from Fowler (_Refactoring_, chapter 3). It applies also when a repository has no written standards. Two rules control it:

- **The repository is more important.** A written standard of the repository always wins. If it recommends something that the baseline reports, do not report that smell.
- **A smell is always a judgment.** Each smell is a possible problem ("possible Feature Envy"), and never a clear violation. As for all standards here, do not report what a tool already finds.

Each smell tells *what it is* and → *how to correct it*. Compare it with the diff:

- **Mysterious Name**: the name of a function, a variable or a type does not tell what it does or contains. → Give it a new name. If you cannot find a correct name, the design is not clear.
- **Duplicated Code**: the same logic is in more than one hunk or file of the change. → Move the shared logic to one location, and call it from the two locations.
- **Feature Envy**: a method uses the data of a different object more than its own data. → Move the method to that data.
- **Data Clumps**: the same fields or parameters are always together. → Put them into one type, and pass that type.
- **Primitive Obsession**: a primitive or a string is used for a domain concept that must have its own type. → Give the concept its own small type.
- **Repeated Switches**: the same `switch` or `if` sequence on the same type occurs again and again. → Use polymorphism, or one map that all locations share.
- **Shotgun Surgery**: one logical change makes edits necessary in many files. → Put the code that changes together into one module.
- **Divergent Change**: one file or module changes for two or more reasons that are not related. → Divide it, so that each module changes for one reason.
- **Speculative Generality**: abstraction, parameters or hooks that the specification does not ask for. → Delete them, and wait until they are necessary.
- **Message Chains**: a long path such as `a.b().c().d()` that the caller must not know. → Hide the path behind one method of the first object.
- **Middle Man**: a class or a function that mostly calls a different one, and does almost nothing itself. → Remove it, and call the target directly.
- **Refused Bequest**: a subclass, or a type that implements an interface, ignores or replaces most of what it inherits. → Remove the inheritance, and use composition.

### 4. Start the two subagents in parallel

Start the two subagents together, in the foreground. Then put their reports together.

If the caller tells you that the change is **small**, start one subagent and not two. Give it the two prompts. It reports each axis below its own heading.

The prompt for the **Standards subagent** contains:

- The full diff command and the list of commits.
- The list of standards files from step 3, **and the full smell baseline from step 3**. The subagent cannot read the baseline in a different way.
- The task: "Report for each file or hunk: (a) each location where the diff violates a written standard. Name the standard (the file and the rule). (b) Each smell of the baseline that you see. Name it and quote the hunk. Tell which results are clear violations and which are judgments. A violation of a written standard can be clear. A smell is always a judgment, and a written standard of the repository is more important than the baseline. Do not report what a tool already finds. Use fewer than 400 words."

The prompt for the **Specification subagent** contains:

- The diff command and the list of commits.
- The path or the contents of the specification. For an outline, also the slices that you review.
- The task: "Report: (a) requirements of the specification that are missing or not complete. (b) Behavior in the diff that nobody asked for. (c) Requirements that look complete, but where the code looks incorrect. (d) Behavior in the diff that no test examines, unless `docs/testing.md` lists it as tested by hand or not tested. Look at the limits of each rule that the diff adds or uses. The last value that the rule accepts must have a test. The first value that it refuses must also have a test. Quote the line of the specification for each result that has one. Use fewer than 400 words."

If there is no specification, do not start the Specification subagent. Write this in the final report.

### 5. Put the reports together

Show the two reports below the headings `## Standards` and `## Specification`. Use the words of the subagents, with only small corrections. Do **not** mix the results or change their sequence, because the two axes are separate on purpose (see _Why there are two axes_).

At the end, write a summary of one line. It gives the number of results for each axis, and the worst problem _on each axis_, if there is one. Do not select one worst problem from the two axes.

## Why there are two axes

A change can pass on one axis and fail on the other:

- The code obeys each standard, but it does the wrong thing: **Standards pass, Specification fails.**
- The code does exactly what the issue asks for, but it does not obey the conventions of the project: **Specification passes, Standards fail.**

With separate reports, one axis cannot hide the other.
