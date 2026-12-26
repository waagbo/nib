# Checking screens in a browser

The screens are checked by hand; the spec rules out an automated browser suite. Keep driver scripts in a scratch directory, outside the repo.

## Start

`npm run build`, then run `node scripts/browser-check.mjs` in the background. It prints the Board's URL and login once ready, on port `PORT` (3999 when not set). Stop it by its process id, which also drops its database.

## Drive

Playwright is not a dependency of this repo. Where it is installed globally, `require` it from `$(npm root -g)/playwright`.

For touch, open a context with `hasTouch` and `isMobile`, and send `Input.dispatchTouchEvent` over a CDP session. Hold still for longer than the drag delay before moving; move at once to swipe.

## Traps

- A Card dragged into another List joins it at once, so the Cards there move. Read a target's position during the drag.
- A Card opens after the hash changes. Wait for `dialog[open]` before pressing Escape, or the dialog opens afterwards and covers the Board.
- Before asserting that something cancels a drag, assert that one is under way (`.lifted` exists).
- An emulated vertical swipe that follows a sideways one sometimes does not scroll, with or without drag and drop. Compare with an earlier build before blaming a change.
- Holding a drag at the screen's edge scrolls through every List to the "New list" form.
