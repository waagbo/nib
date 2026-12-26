# UI prototype

Make **some very different variants of the user interface** on one route. The user goes from one variant to the next with a bar at the bottom of the page. They select one variant, or parts from each, and remove the other variants.

If the question is about logic or state, and not about what something looks like, this is the incorrect branch. Use [LOGIC.md](LOGIC.md).

## When this is the correct branch

- "What can this page look like?"
- "Show me some options for this dashboard before I decide."
- "Try a different layout for the settings screen."
- All cases where the user has some ideas that are not clear and cannot compare them.

## Two shapes: use shape A if possible

It is much easier to judge a prototype **together with the other parts of the app**: the real header, the real sidebar, the real data and the real density. On a separate temporary route, each variant looks good, because there is nothing to compare it with. Use shape A when an existing page can contain the variants. Use shape B only when the prototype has no related page.

### Shape A: a change to an existing page (preferred)

The route exists. Show the variants **on the same route**, and select them with a URL parameter `?variant=`. The code that gets the data, the parameters and the login check stay. Only the part that draws the page changes. This is the default. Use it unless there is a specific reason not to.

Sometimes there is no page for the prototype, but it _usually belongs in one_. Examples are a new section of the dashboard, a new card on the settings screen, or a new step in an existing flow. This is also shape A. Put the variants in that page.

### Shape B: a new page (last alternative)

Use this only when no existing page can contain the prototype. Examples are a new area at the top level, or a flow that does not belong in any page.

Make a **temporary route** that obeys the routing convention of the project. Do not make a new structure at the top level. Give it a name that shows that it is a prototype (for example, put the word `prototype` in the path or the file name). Use the same parameter `?variant=`.

Before you select shape B, ask again: is there really no existing page that can contain this? An empty route hides design problems that a full page shows.

The bar at the bottom is the same for the two shapes.

## Process

### 1. Write the question and select the number of variants

The default is **3 variants**. The maximum is 5, because more variants are not very different and make the decision difficult.

Write the plan in one line, adjacent to the prototype or in a comment at the top of the file:

> "Three variants of the settings page on the existing route `/settings`. Select one with `?variant=`."

Then the plan is clear, also when the user is not there to answer.

### 2. Make very different variants

Write each variant. Each one must agree with these things:

- The purpose of the page, and the data that the page has.
- The component library and the styles of the project (TailwindCSS, shadcn, MUI, plain CSS or others).
- A clear name for the exported component, such as `VariantA`, `VariantB`, `VariantC`.

The variants must have a **different structure**: a different layout, a different sequence of information, a different main action. Different colors are not sufficient. Three similar grids of cards are not a UI prototype. If two variants are too similar, write one again with the clear instruction "do not use a grid of cards".

### 3. Connect the variants

Make one switcher component on the route:

```tsx
// pseudocode: change it to agree with the framework of the project
const variant = searchParams.get('variant') ?? 'A';
return (
  <>
    {variant === 'A' && <VariantA {...data} />}
    {variant === 'B' && <VariantB {...data} />}
    {variant === 'C' && <VariantC {...data} />}
    <PrototypeSwitcher variants={['A','B','C']} current={variant} />
  </>
);
```

For shape A (an existing page), keep all the code that gets the data above the switcher. Only the part of the page that you draw changes with the variant.

For shape B (a new page), the temporary route `/prototype/<name>` uses the same switcher.

### 4. Build the bar at the bottom

Make a small bar with a fixed position at the bottom center of the screen. It has three parts:

- **A left arrow**: goes to the previous variant. From the first variant, it goes to the last one.
- **The name of the variant**: shows the key of the current variant. If the variant exports a name, it shows that name also, for example `B (Sidebar layout)`.
- **A right arrow**: goes to the next variant. From the last variant, it goes to the first one.

The bar has this behavior:

- A click on an arrow updates the URL parameter. Use the router of the framework, for example `router.replace` in Next or `navigate` in React Router. Then the user can share the variant and load the page again.
- The keys `←` and `→` do the same. Do not use these keys when an `<input>`, a `<textarea>` or a `[contenteditable]` has the focus.
- The bar looks different from the page (for example, high contrast and a small shadow). Then it is clear that it is not part of the design.
- The bar is hidden in production. Use `process.env.NODE_ENV !== 'production'` or a similar check. Then users never see the bar, also if a person merges the prototype by mistake.

Put the switcher into one shared component, so that the two shapes can use it. Put it where the project keeps its shared UI components.

### 5. Give it to the user

Give the user the URL and the keys for `?variant=`. The user looks at the variants when they have time. The most useful answer is usually **"I want the header from B with the sidebar from C"**. That is the design that they ask for.

### 6. Record the answer and clean up

When the user selected a variant, record the answer: which variant, and why. Then record the prototype as [SKILL](SKILL.md) tells you. Put the selected variant into the real code. Move the other variants to the temporary branch, and not to main:

- **Shape A**: put the selected variant into the existing page. Remove the other variants and the switcher from main.
- **Shape B**: move the selected variant to a real route. Remove the temporary route and the switcher from main.

The full set of variants is the primary source, so keep it on the temporary branch. Do not keep variants or the switcher on the main branch. There they quickly become incorrect and confuse the next reader.

## Anti-patterns

- **Variants that are different only in color or text.** This is a small change, not a prototype. Real variants have a different structure.
- **Too much shared code between variants.** A shared `<Header>` is correct. A shared `<Layout>` is not, because each variant must be free to change the layout.
- **Variants that change real data.** Prototypes that only read data are correct. If a variant must change data, connect it to a stub. The question is "What can this look like?", and not "Does the backend work?"
- **A prototype that goes directly to production.** The code of a variant has no tests and handles few errors. Write it again correctly when you put it into the real code.
