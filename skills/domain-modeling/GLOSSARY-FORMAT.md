# GLOSSARY.md format

## Structure

```md
# {Context Name}

{One or two sentences: what this context is, and why it exists.}

## Language

**Order**:
{One or two sentences that describe the term}
_Avoid_: Purchase, transaction

**Invoice**:
A request for payment that the company sends to a customer after delivery.
_Avoid_: Bill, payment request

**Customer**:
A person or an organization that places orders.
_Avoid_: Client, buyer, account
```

## Rules

- **Select one word.** If there is more than one word for a concept, select the best word. List the other words after `_Avoid_`.
- **Keep definitions short.** Use a maximum of two sentences. Tell what the thing IS, not what it does.
- **Include only terms of this project.** General software concepts (timeouts, error types, utility patterns) do not belong here, also when the project uses them frequently. Before you add a term, ask this question. Is this a concept of this context, or a general software concept? Only the first type belongs here.
- **Put terms in groups with subheadings** when there are clear groups. If all terms belong to one area, a list without groups is correct.

## Single context and multiple contexts

**Single context (most repositories):** one `GLOSSARY.md` at the root of the repository.

**Multiple contexts:** a `GLOSSARY-MAP.md` at the root lists the contexts, where they are, and the relations between them:

```md
# Glossary Map

## Contexts

- [Ordering](./src/ordering/GLOSSARY.md): receives customer orders and follows their progress
- [Billing](./src/billing/GLOSSARY.md): makes invoices and processes payments
- [Fulfillment](./src/fulfillment/GLOSSARY.md): controls the work in the warehouse and the deliveries

## Relationships

- **Ordering → Fulfillment**: Ordering sends `OrderPlaced` events. Fulfillment uses them to start its work.
- **Fulfillment → Billing**: Fulfillment sends `ShipmentDispatched` events. Billing uses them to make invoices.
- **Ordering ↔ Billing**: they share the types `CustomerId` and `Money`
```

Find which structure applies:

- If `GLOSSARY-MAP.md` exists, read it to find the contexts.
- If only a `GLOSSARY.md` at the root exists, there is a single context.
- If the two files do not exist, make a `GLOSSARY.md` at the root for the first clear term.

If there are multiple contexts, find the context of the current topic. If it is not clear, ask.
