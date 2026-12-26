# How to make modules deeper

This file tells how to change a group of shallow modules into one deep module safely. The dependencies of the group decide the procedure. It uses the terms in [SKILL.md](SKILL.md): **module**, **interface**, **seam**, **adapter**.

## Categories of dependencies

Find the category of each dependency of the group. The category decides how you test the deep module through its seam.

### 1. In the same process

These are pure calculations and state in memory, without input or output. You can always make such a group deeper. Merge the modules, and test directly through the new interface. An adapter is not necessary.

### 2. With a local replacement

These dependencies have a local replacement for tests, such as PGLite for Postgres, or a file system in memory. You can make the group deeper if the replacement exists. The test suite runs the deep module with the replacement. The seam is internal, and there is no port at the external interface of the module.

### 3. Remote, but your own (ports and adapters)

These are your own services on the other side of a network, such as microservices or internal APIs. Define a **port** (an interface) at the seam. The deep module owns the logic. You give it the transport as an **adapter**. The tests use an adapter in memory. Production uses an adapter for HTTP, gRPC or a queue.

A recommendation can look like this: _"Define a port at the seam. Write an HTTP adapter for production and an adapter in memory for tests. Then the logic is in one deep module, although it is deployed on more than one machine."_

### 4. External (mock)

These are external services that you do not control, such as Stripe or Twilio. The deep module gets the external dependency as a port. The tests supply a mock adapter.

## Rules for seams

- **One adapter is a possible seam. Two adapters are a real seam.** Do not add a port unless two adapters are necessary, usually for production and for tests. A seam with one adapter only makes the code longer.
- **Internal seams and external seams.** A deep module can have internal seams, which only its implementation and its own tests use. It also has the external seam at its interface. Do not show an internal seam in the interface only because a test uses it.

## Tests: replace, do not add a layer

- When there are tests at the interface of the deep module, the old unit tests of the shallow modules are waste. Delete them.
- Write new tests at the interface of the deep module. The **interface is the test surface**.
- The tests examine results that you can see through the interface, and not the internal state.
- The tests continue to pass after an internal refactor, because they describe behavior and not the implementation. If a test must change when only the implementation changes, it tests behind the interface.
