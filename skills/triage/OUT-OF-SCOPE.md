# Records of refused requests

The folder `.out-of-scope/` in a repository contains permanent records of refused feature requests. It has two functions:

1. **Memory**: it records why the maintainer refused a feature. Thus the reason stays after the issue is closed.
2. **No repeated discussion**: when a new issue is similar to a refused request, the skill shows the earlier decision.

## Folder structure

```
.out-of-scope/
├── dark-mode.md
├── plugin-system.md
└── graphql-api.md
```

There is one file for each **concept**, not for each issue. If more than one issue asks for the same thing, they are in the same file.

## File format

Write the file as a short design document, and not as an entry in a database. Use paragraphs, code and examples, so that a new reader understands the reason. Call the Skill tool with "nib:technical-english", and write the file in that language.

````markdown
# Dark Mode

This project does not have a dark mode or themes that the user can select.

## Why this is out of scope

The code that draws the page uses one color palette from `ThemeConfig`. For
more than one theme, these parts are necessary:

- A provider for the theme around all the components
- Styles in each component that read the theme
- A store for the theme that the user selected

This is a large change of the architecture. It does not agree with the purpose
of the project, which is to write content. The consumers who show the output
can add themes themselves.

```ts
// The current ThemeConfig cannot change while the program runs:
interface ThemeConfig {
  colors: ColorPalette; // one palette, set when you build the project
  fonts: FontStack;
}
```

## Prior requests

- #42: "Add dark mode support"
- #87: "Night theme for accessibility"
- #134: "Dark theme option"
````

### The name of the file

Use a short name for the concept, in kebab-case: `dark-mode.md`, `plugin-system.md`, `graphql-api.md`. The name must tell a reader what the maintainer refused, without the contents of the file.

### The reason

Give the real reason. "We do not want this" is not a reason. A good reason refers to one of these:

- The scope or the purpose of the project ("This project is for X. Themes are the work of the consumers.")
- A technical limit ("This makes Y necessary, and Y does not agree with our Z architecture.")
- A decision about the direction ("We use A and not B, because...")

The reason must stay true for a long time. Do not write about temporary conditions ("we are too busy now"). They are a delay, not a refusal.

## When to read `.out-of-scope/`

In triage (step 1, "Get the context"), read all the files in `.out-of-scope/`. For each new issue:

- Compare the request with the concepts in the files.
- Compare the concept, not the words: "night theme" agrees with `dark-mode.md`.
- If a concept agrees, tell the maintainer. "This is similar to `.out-of-scope/dark-mode.md`. We refused it before because [reason]. Is that decision still correct?"

The maintainer can give one of these answers:

- **Yes**: add the new issue to the list "Prior requests" in the file, then close the issue.
- **No**: delete or update the file, and continue with the usual triage of the issue.
- **It is a different request**: continue with the usual triage of the issue.

## When to write in `.out-of-scope/`

Write here only when an **enhancement** (not a bug) is _refused_ as `wontfix`. This applies to enhancement PRs in the same way as to issues. Record a refused PR here, so that the same request does not come back as new code.

Do **not** write here when something is closed as `wontfix` because it **exists**. That is a built feature, not a refused feature. A record of it makes later comparisons incorrect. The last comment on the issue tells where the feature is.

Do these steps:

1. The maintainer decides that a feature request is out of scope.
2. Look for a file for this concept in `.out-of-scope/`.
3. If there is one, add the new issue to the list "Prior requests".
4. If there is none, make a new file. Write the name of the concept, the decision, the reason and the first request.
5. Write a comment on the issue. Explain the decision and name the file in `.out-of-scope/`.
6. Close the issue with the label `wontfix`.

## How to update or remove a file

If the maintainer changes a decision about a refused concept:

- Delete the file in `.out-of-scope/`.
- Do not open the old issues again. They are historical records.
- Continue with the usual triage of the new issue that caused the change.
