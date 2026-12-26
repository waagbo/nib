# Checking the UI in a browser

The spec gives the UI no automated tests. After changing anything in `src/web`, run:

```sh
npm run check:browser
```

It needs `DATABASE_URL` and an installed Google Chrome. It builds the app, runs it in a throwaway schema, and checks screen widths (as Owner and as Member) and dragging by touch and mouse. Read the screenshots it saves too: it catches overflow, not untidiness.

For anything it doesn't cover, add a check to `scripts/browser-check.mjs`.

## Traps

- `localhost` is a secure context, so it hides plain-HTTP problems. Use a mapped hostname, as the script does.
- Headless Chrome sometimes ignores an upward swipe straight after a sideways one, even on a bare page. Give each gesture a fresh page.
- It is an emulated phone. The on-screen keyboard and iOS Safari need a real one.
