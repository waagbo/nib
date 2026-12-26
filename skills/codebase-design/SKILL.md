---
name: codebase-design
description: Shared terms for the design of deep modules. Use when the user asks to design or improve the interface of a module, to find modules to make deeper, to decide where a seam goes, or to make code easier to test or to navigate for an agent. Use also when a different skill must have the terms for deep modules.
user-invocable: false
---

# Codebase design

Design **deep modules**: much behavior behind a small interface, at a clean seam, with tests through that interface. Use these terms and principles each time you design or change the structure of code. The purpose is leverage for callers, locality for maintainers, and code that is easy to test.

## Glossary

Use exactly these terms. Do not replace them with "component", "service", "API" or "boundary". It is most important that the language is always the same.

**Module**: anything with an interface and an implementation. The size is not important: a function, a class, a package, or a slice through more than one layer. _Avoid_: unit, component, service.

**Interface**: all that a caller must know to use the module correctly. This is the type signature, but also invariants, rules for the sequence of calls, errors, necessary configuration and performance. _Avoid_: API, signature (they refer only to the types).

**Implementation**: what is in a module, its code. This is different from an **Adapter**. A thing can be a small adapter with a large implementation (a Postgres repository). It can also be a large adapter with a small implementation (a fake in memory). Use "adapter" when you speak about the seam, and "implementation" in all other cases.

**Depth**: the leverage at the interface. It is the quantity of behavior that a caller or a test can use for each unit of interface that they must learn. A module is **deep** when much behavior is behind a small interface. A module is **shallow** when the interface is almost as complex as the implementation.

**Seam** _(Michael Feathers)_: a place where you can change behavior and do not edit the code in that place. It is the _location_ of the interface of a module. The location of the seam is a separate decision, and is different from what goes behind it. _Avoid_: boundary (it has a different meaning in DDD, the bounded context).

**Adapter**: a concrete thing that satisfies an interface at a seam. The word describes its _role_ (which position it fills), and not its contents.

**Leverage**: what callers get from depth. They get more behavior for each unit of interface that they learn. One implementation has value at N calls and in M tests.

**Locality**: what maintainers get from depth. Changes, bugs, knowledge and tests are in one place, and not in all the callers. One correction in that place corrects all the callers.

## Deep and shallow

**Deep module** = small interface + large implementation:

```
┌─────────────────────┐
│   Small Interface   │  ← Few methods, simple parameters
├─────────────────────┤
│                     │
│  Deep Implementation│  ← Complex logic is hidden
│                     │
└─────────────────────┘
```

**Shallow module** = large interface + small implementation (avoid this):

```
┌─────────────────────────────────┐
│       Large Interface           │  ← Many methods, complex parameters
├─────────────────────────────────┤
│  Thin Implementation            │  ← Only passes the calls on
└─────────────────────────────────┘
```

When you design an interface, ask these questions:

- Can I decrease the number of methods?
- Can I make the parameters simpler?
- Can I hide more complexity in the module?

## Principles

- **Depth is a property of the interface, not of the implementation.** A deep module can contain small parts that you can mock and replace. They are not part of the interface. A module can have **internal seams**, which only its implementation and its own tests use. It also has the **external seam** at its interface.
- **The deletion test.** Think that you delete the module. If the complexity goes away, the module only passed calls on. If the complexity comes back in N callers, the module had value.
- **The interface is the test surface.** Callers and tests use the same seam. If you must test _behind_ the interface, the module probably has the incorrect shape.
- **One adapter is a possible seam. Two adapters are a real seam.** Do not add a seam unless two or more different implementations go behind it.

## Design for tests

A good interface makes tests easy:

1. **Accept dependencies, do not make them.**

   ```typescript
   // Easy to test
   function processOrder(order, paymentGateway) {}

   // Difficult to test
   function processOrder(order) {
     const gateway = new StripeGateway();
   }
   ```

2. **Return results, do not cause side effects.**

   ```typescript
   // Easy to test
   function calculateDiscount(cart): Discount {}

   // Difficult to test
   function applyDiscount(cart): void {
     cart.total -= discount;
   }
   ```

3. **Keep the interface small.** With fewer methods, fewer tests are necessary. With fewer parameters, the setup of a test is simpler.

## Relations

- A **Module** has exactly one **Interface**, which callers and tests see.
- **Depth** is a property of a **Module**. You measure it against its **Interface**.
- A **Seam** is the location of the **Interface** of a **Module**.
- An **Adapter** is at a **Seam** and satisfies the **Interface**.
- **Depth** gives **Leverage** to callers and **Locality** to maintainers.

## Definitions that we do not use

- **Depth as the number of implementation lines for each interface line** (Ousterhout): this gives a reward for a longer implementation. We use depth as leverage.
- **"Interface" as the TypeScript keyword `interface` or the public methods of a class**: this is not sufficient. Here, the interface includes each fact that a caller must know.
- **"Boundary"**: it has a different meaning in DDD (the bounded context). Use **seam** or **interface**.

## More information

- **To make a group of modules deeper**, see [DEEPENING.md](DEEPENING.md): the categories of dependencies, the rules for seams, and tests that replace the old tests.
- **To compare different interfaces**, see [DESIGN-IT-TWICE.md](DESIGN-IT-TWICE.md): subagents design the interface in very different ways, in parallel. Then you compare depth, locality and the location of the seam.
