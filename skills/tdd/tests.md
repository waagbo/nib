# Good and bad tests

## Good tests

**Like an integration test**: test through real interfaces. Do not use mocks of internal parts.

```typescript
// GOOD: tests behavior that you can see
test("user can checkout with valid cart", async () => {
  const cart = createCart();
  cart.add(product);
  const result = await checkout(cart, paymentMethod);
  expect(result.status).toBe("confirmed");
});
```

A good test has these properties:

- It tests behavior that is important to users or callers
- It uses only the public API
- It continues to pass after an internal refactor
- It describes WHAT the system does, not HOW
- It has one logical assertion

## Bad tests

**Tests of implementation details**: they are connected to the internal structure.

```typescript
// BAD: tests implementation details
test("checkout calls paymentService.process", async () => {
  const mockPayment = jest.mock(paymentService);
  await checkout(cart, payment);
  expect(mockPayment.process).toHaveBeenCalledWith(cart.total);
});
```

These are signs of a bad test:

- It uses mocks of internal parts
- It tests private methods
- It examines the number or the sequence of calls
- It fails after a refactor that did not change the behavior
- Its name describes HOW, not WHAT
- It does not use the interface to see the result

```typescript
// BAD: does not use the interface to see the result
test("createUser saves to database", async () => {
  await createUser({ name: "Alice" });
  const row = await db.query("SELECT * FROM users WHERE name = ?", ["Alice"]);
  expect(row).toBeDefined();
});

// GOOD: uses the interface to see the result
test("createUser makes user retrievable", async () => {
  const user = await createUser({ name: "Alice" });
  const retrieved = await getUser(user.id);
  expect(retrieved.name).toBe("Alice");
});
```

**Tautological tests**: the expected value comes from the same calculation as the code. Thus the test always passes.

```typescript
// BAD: the test calculates the expected value in the same way as the code
test("calculateTotal sums line items", () => {
  const items = [{ price: 10 }, { price: 5 }];
  const expected = items.reduce((sum, i) => sum + i.price, 0);
  expect(calculateTotal(items)).toBe(expected);
});

// GOOD: the expected value is an independent, known value
test("calculateTotal sums line items", () => {
  expect(calculateTotal([{ price: 10 }, { price: 5 }])).toBe(15);
});
```
