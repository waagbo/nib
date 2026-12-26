# ADR format

The ADRs are in `docs/adr/`. Their names have a sequence number: `0001-slug.md`, `0002-slug.md`.

Make the folder `docs/adr/` only when the first ADR is necessary.

## Template

```md
# {Short title of the decision}

{One to three sentences: the context, the decision, and the reason.}
```

This is sufficient. An ADR can be one paragraph. Its value is the record _that_ you made a decision and _why_. Its value is not the number of sections.

## Optional sections

Include these sections only when they have real value. Most ADRs do not have them.

- **Status** in the frontmatter (`proposed | accepted | deprecated | superseded by ADR-NNNN`): useful when you change a decision later.
- **Considered Options**: only when the reader must remember the alternatives that you did not select.
- **Consequences**: only when there are effects that the reader does not expect.

## Numbers

Find the highest number in `docs/adr/`, and add one.

## When to offer an ADR

These three conditions must be true:

1. **Difficult to reverse**: it is expensive to change the decision later.
2. **Not expected**: a later reader will look at the code and ask, "Why did they do it this way?"
3. **The result of a real comparison**: there were real alternatives, and you selected one for specific reasons.

If a decision is easy to reverse, do not write an ADR, because you can reverse it. If the decision is as expected, nobody will ask for the reason. If there was no real alternative, there is nothing to record.

### Decisions that can have an ADR

- **The shape of the architecture.** "We use a monorepo." "The write model is event-sourced, and Postgres contains the read model."
- **The connection between contexts.** "Ordering and Billing communicate with domain events, and not with synchronous HTTP."
- **Technology that is expensive to replace.** The database, the message bus, the auth provider and the deployment target. Do not include each library. Include only the ones that take three months to replace.
- **Limits and scope.** "The Customer context owns the customer data. Other contexts refer to it only by ID." What you decide not to do is as important as what you decide to do.
- **Differences on purpose from the usual way.** "We write the SQL by hand and do not use an ORM, because X." This applies when a good engineer will expect the opposite. With the ADR, the next engineer does not "correct" something that is there on purpose.
- **Limits that the code does not show.** "We cannot use AWS because of legal requirements." "Response times must be less than 200 ms because of the contract for the partner API."
- **Alternatives that you did not select, when the reason is not clear.** If you compared GraphQL and REST, and the reason for REST is not easy to see, record it. If you do not, a person will propose GraphQL again in six months.
