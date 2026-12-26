---
name: technical-english
description: "Write a document in Simplified Technical English: short sentences, simple verbs, one word for one thing. Use when another skill or the user asks for that language."
user-invocable: false
---

# Simplified Technical English

Simplified Technical English (STE, ASD-STE100) is English with strict rules, made for technical documents. It is easy to read and difficult to misunderstand, also for a reader who learned English as a second language.

Use it for the document that the caller names, and for the labels in its diagrams. Keep these as they are:

- Code, commands, file names, test names and error messages.
- The text in the user interface of the product.
- The headings of a template, and the words that you quote.
- The text that the document already has, unless the user asks for a rewrite.

If the document is in a different language, continue in that language. Then use only the rules for sentences.

**The facts are more important than the language.** Keep each condition, exception and limit, in the same sentence as its instruction. Do not replace an exact word with a word that has a wider meaning. If you do not know which part does an action, do not invent it.

## Sentences

- An instruction has a maximum of 20 words. All other sentences have a maximum of 25 words.
- Write one instruction in each sentence, and one topic in each paragraph. A paragraph has a maximum of six sentences.
- Put the condition first: "If the tests fail, read the log."
- Keep "the", "a" and "that". Do not use contractions.
- Do not use semicolons. In a table cell, put commas between the items.
- A table cell or a diagram label can be a short phrase.

## Verbs

- Start an instruction with the verb: "Run the tests."
- Use the active voice, and name the part that does the action: "The server deletes the session."
- Use only simple tenses: "deletes", "deleted", "will delete".
- Write "when you start the server", not "when starting the server". A technical name can end in -ing: "logging".
- Use "must" for a rule, "can" for a possibility or a permission, and "we recommend" for a recommendation. Do not use "should", "may", "might" or "would".

## Words

- Use one word for one thing, each time. If `GLOSSARY.md` exists, get the word from there.
- A technical word is correct when the project or its technology uses it: "session", "deploy". If the glossary does not have a term of the project, explain it at its first use.
- Do not put more than three nouns together: "the limit for login attempts".
- For all other things, use the short, usual word:

| Write | Do not write |
| ----- | ------------ |
| make sure | ensure, verify, confirm |
| do, use, let | perform, utilize, allow |
| start, stop | commence, terminate |
| show | display, indicate |
| before, after | prior to, subsequent to |
| but, thus, because | however, therefore, since |
| more, sufficient, many | additional, enough, numerous |

You are done when each sentence that you wrote obeys these rules, and no rule removed a fact.
