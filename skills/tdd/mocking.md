# When to use a mock

Use a mock only at the **limits of the system**:

- External APIs (payment, email and more)
- Databases (sometimes, but a test database is better)
- Time and random values
- File system (sometimes)

Do not use a mock for these:

- Your own classes and modules
- Internal parts that work together
- All other things that you control

## Interfaces that are easy to mock

At the limits of the system, design interfaces that are easy to mock:

**1. Use dependency injection**

Pass external dependencies to the function. Do not make them in the function:

```typescript
// Easy to mock
function processPayment(order, paymentClient) {
  return paymentClient.charge(order.total);
}

// Hard to mock
function processPayment(order) {
  const client = new StripeClient(process.env.STRIPE_KEY);
  return client.charge(order.total);
}
```

**2. Use an interface like an SDK, not one general fetch function**

Make one function for each external operation. Do not make one general function with conditional logic:

```typescript
// GOOD: you can mock each function independently
const api = {
  getUser: (id) => fetch(`/users/${id}`),
  getOrders: (userId) => fetch(`/users/${userId}/orders`),
  createOrder: (data) => fetch('/orders', { method: 'POST', body: data }),
};

// BAD: the mock must contain conditional logic
const api = {
  fetch: (endpoint, options) => fetch(endpoint, options),
};
```

This gives you these results:

- Each mock returns one specific shape
- The setup of the test has no conditional logic
- You can easily see which endpoints a test uses
- Each endpoint has its own types
