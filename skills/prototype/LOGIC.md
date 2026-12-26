# Logic prototype

A logic prototype is one HTML file, a **demo that you can share**. Any person can operate a state model with buttons. Use it when the question is about **business logic, state transitions or the shape of data**. Such a model can look correct on paper, but you see its mistakes only when you try real cases.

It is one file with nothing to install. Thus you can give it to a person who is not a developer: a designer, a product manager or a domain expert. They can try the model themselves. Use their language in the demo, and not the language of the code.

## When this is the correct branch

- "I am not sure if this state machine handles the case where X occurs and then Y."
- "Can this data model represent the case where..."
- "I must know what the API can look like before I write it."
- All questions where a person must **push buttons and see the state change**.

If the question is "What can this look like?", this is the incorrect branch. Use [UI.md](UI.md).

## Process

### 1. Write the question

Before you write code, write which state model and which question the prototype is for. Write one paragraph at the top of the demo, where the user sees it, and not only in a comment. A logic prototype that answers the incorrect question is waste. If the question is on the page, the user can examine it now or later.

### 2. Put the logic into a separate module

Put the logic that answers the question into one `<script>` block. Write it as a small, pure module that you can move into the real code later. The page around it is temporary. This module is not.

The question decides the correct shape:

- **A pure reducer**: `(state, action) => state`. Good when actions are separate events and the state is one value.
- **A state machine**: explicit states and transitions. Good when "Which actions are possible now?" is part of the question.
- **A small set of pure functions** on a simple data type. Good when there is no current state, only changes of data.
- **A class or a module with clear methods**. Good when the logic must keep an internal state.

Select the shape that is best for the question. Do _not_ select the shape that is easiest to connect to a page. Keep the module pure: no DOM, no `document`, and no button handlers in it. The page calls the module, and the module never calls the page. Thus the module stays useful after the prototype. When the question has an answer, you can move the module into the real code.

### 3. Build the HTML file

Write one file with plain HTML, CSS and JS. Use no framework, no bundler and no server. Put all parts in the file, so that it opens with a double click and works as an email attachment.

Write it for a person who is not a developer. Each label is in the **domain language**. The buttons and the state use the words of the business, and not the words of the reducer. Explain in simple words what occurs.

Use a clear layout, from top to bottom:

1. **A title and one line of explanation**: what the user can examine with this demo (the question from step 1).
2. **The current state**: the full related state in a panel that is easy to read. Use fields with labels, and not raw JSON. Draw it again after each click, so that the user sees the change. If it helps the reader, show what changed.
3. **Buttons for free use**: one button for each action, always available. The user can try the actions in any sequence. Each click sends its action and draws the state again.
4. **Guided examples**: a set of **scenarios**, with one tab for each. Each tab has a short description in simple words: the situation, and what to look at. Below it are the **buttons to push**, in sequence. Each step is a real button. A click does the action and goes to the next step. Each example starts from the same known state, so that it always runs in the same way.

Select scenarios that show the difficult cases: the usual path, an unusual case, and an action that must not be possible.

Make the page attractive but simple: clear typography, sufficient space and one accent color. Do not use animations. Nothing must take attention away from the state and the buttons.

### 4. Give it to the user

Send the file, or open it for the user. The user tries the examples and the buttons when they have time. The important moments are when they tell you "that must not be possible" or "I expected a different result". These are bugs in the _idea_, and to find them is the purpose. If the user asks for new actions or a new scenario, add them.

### 5. Record the answer and the prototype

When the prototype gave its answer, record the answer. Then record the prototype as [SKILL](SKILL.md) tells you. For a logic prototype:

- Move the proven module (the reducer, the state machine or the functions) into the real code.
- Put the HTML page on the temporary branch, which keeps the prototype as a primary source. It is one file, so it stays easy to run there.

## Anti-patterns

- **Do not add tests.** A prototype that must have tests is not a prototype.
- **Do not connect it to the real database.** Use a state in memory, unless the question is about stored data.
- **Do not make it general.** Do not think about "what if we must support X later". The prototype answers one question.
- **Do not mix the logic and the page.** If the module uses the DOM, `document` or button handlers, you cannot move it. The page is a thin layer around a pure module.
- **Do not use a framework, a bundler or a server.** The user opens one file with a double click. A React app or a dev server makes the demo difficult to share.
- **Do not put the HTML page into production.** The page is for a person who tries it by hand. Only the logic module is worth keeping.
