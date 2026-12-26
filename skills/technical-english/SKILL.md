---
name: technical-english
description: "Write documentation in Simplified Technical English. Use before you write or change a document for the project: the README, a file in docs/, the glossary, an ADR, an outline, an issue or a pull request."
user-invocable: false
---

# Simplified Technical English

Simplified Technical English (STE, ASD-STE100) is a language with strict rules. The rules make a text easy to read and difficult to misunderstand. They help readers who learned English as a second language, and they help agents.

Write each document for the project in STE: the README, the files in `docs/`, the glossary, the ADRs, the outlines, the issues and the pull requests. The labels in a diagram are also part of a document.

Do not apply STE to these texts:

- Code, commands, file names, test names and error messages.
- The text in the user interface of the product.
- The words that a person said or wrote, when you quote them.

If the project writes its documents in a different language, write in that language. Then use only the rules for sentences.

When you change an existing document, write only your new text in STE. Do not rewrite the other text, unless the user tells you to. Do not change the headings of a template.

**The facts are more important than the language.** Each condition, exception and limit must stay in the text:

- When you divide a sentence, keep each condition in the same sentence as its instruction.
- Do not replace an exact word with a word that has a wider meaning.
- If you do not know which part does an action, do not invent it.

## Sentences

- An instruction has a maximum of 20 words. All other sentences have a maximum of 25 words.
- Write one instruction in each sentence. Write about one topic in each paragraph.
- A paragraph has a maximum of six sentences.
- Put the condition first: "If the tests fail, read the log."
- Use a list for a sequence of steps, or when a sentence with many items is too long.
- Do not remove "the", "a" or "that" to make a sentence shorter.
- Do not use semicolons or contractions. Write "do not".

A table cell or a diagram label can be a short phrase.

## Verbs

- Start an instruction with the verb: "Run the tests."
- Use the active voice, and name the part that does the action: "The server deletes the session."
- Use only simple tenses: "deletes", "deleted", "will delete".
- Do not use the -ing form of a verb. Write "when you start the server", not "when starting the server". A technical name can have this form: "logging", "event sourcing".
- Use "must" for a rule, "can" for a possibility or a permission, and "we recommend" for a recommendation. Do not use "should", "may", "might" or "would".
- Do not change a recommendation into a rule.
- Use a verb for an action, not a noun: "install the package", not "do the installation of the package".

## Words

- Use one word for one thing, and use that word each time. If `GLOSSARY.md` exists, get the word from there.
- Use the short, usual word:

| Write | Do not write |
| ----- | ------------ |
| make sure | ensure, verify, confirm |
| do | perform, carry out |
| use | utilize, leverage |
| let | allow |
| start, stop | begin, commence, terminate |
| show | display, indicate, surface |
| before, after | prior to, subsequent to |
| but, thus, because | however, therefore, since |
| more, sufficient, many | additional, enough, numerous |

- A technical name or a technical verb is correct when the project or its technology uses it: "session", "PostgreSQL", "deploy", "merge". If a term of the project is not in the glossary, explain it at its first use in the document.
- Do not put more than three nouns together. Write "the limit for login attempts", not "the login attempt rate limit value".
- Use American spelling.

## Before you commit or publish

Read each sentence that you wrote, and compare it with these rules. Count the words in each long sentence, and divide it when it is too long. You are done when each sentence that you wrote obeys the rules, and no rule removed a fact.
