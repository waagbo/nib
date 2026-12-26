/** The HTTP side of the API: the form of requests, the session cookie and the status codes. */
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { CardFields, User } from '../shared/types.js';
import { SESSION_DAYS, type Accounts, type SignedIn } from './accounts.js';
import type { Actor, Boards } from './boards.js';
import { timeBudget, type TimeBudget } from './db.js';
import { AppError, badInput, notFound } from './errors.js';
import { addressKey, rateLimits } from './limits.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** The database time this request has left. */
    budget: TimeBudget;
    /** Set on every route that is not public. */
    user: User;
    token: string;
  }
  interface FastifyContextConfig {
    public?: boolean;
  }
}

const COOKIE = 'session';

const stringBody = (...names: string[]) => ({
  body: {
    type: 'object',
    required: names,
    properties: Object.fromEntries(names.map((name) => [name, { type: 'string' }])),
  },
});

// The largest id the database can hold.
const MAX_ID = 2 ** 31 - 1;

// The fields of a card besides its title, as a body may send them.
const CARD_FIELDS = {
  description: { type: 'string' },
  dueDate: { type: ['string', 'null'] },
  assigneeId: { type: ['integer', 'null'], minimum: 1, maximum: MAX_ID },
};

type CardBody = Partial<CardFields>;

export const api: FastifyPluginAsync<{ accounts: Accounts; boards: Boards }> = async (app, { accounts, boards }) => {
  const limits = rateLimits();
  const addressOf = (request: FastifyRequest) => addressKey(request.ip, request.socket.remoteAddress ?? '');

  app.addHook('onRequest', async (request) => {
    request.budget = timeBudget();
    if (request.routeOptions.config.public) return;
    const token = request.cookies[COOKIE];
    const user = token ? await accounts.userFor(request.budget, token) : undefined;
    if (!user) throw new AppError(401, 'You are not logged in');
    request.user = user;
    request.token = token!;
  });

  // Registered here so that an unknown path under /api needs a session too.
  app.setNotFoundHandler((_, reply) => reply.code(404).send({ error: 'Not found' }));

  const cookieOptions = (request: FastifyRequest) =>
    ({ path: '/', httpOnly: true, sameSite: 'lax', secure: request.protocol === 'https' }) as const;

  function signIn(request: FastifyRequest, reply: FastifyReply, { user, token }: SignedIn) {
    reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: SESSION_DAYS * 24 * 60 * 60 });
    return user;
  }

  app.post<{ Body: { name: string; email: string; password: string } }>(
    '/signup',
    { config: { public: true }, schema: stringBody('name', 'email', 'password') },
    async (request, reply) => {
      const { password } = request.body;
      const name = text(request.body.name, 'Name', 100);
      const email = emailAddress(request.body.email);
      if ([...password].length < 8) throw badInput('The password needs at least 8 characters');
      // Also a taken email counts: it tells that somebody has signed up with it.
      limits.signUps.take(addressOf(request));
      reply.code(201);
      return signIn(request, reply, await accounts.signUp(request.budget, name, email, password));
    },
  );

  app.post<{ Body: { email: string; password: string } }>(
    '/login',
    { config: { public: true }, schema: stringBody('email', 'password') },
    async (request, reply) => {
      const email = emailAddress(request.body.email);
      const address = addressOf(request);
      limits.loginAttempts.take(address);
      // Counted as a failure until it is seen not to be, or guesses sent at once would all get through.
      const takeBackFailure = limits.failedLogins.take(address, await accounts.emailKey(request.budget, email));
      try {
        const signedIn = await accounts.logIn(request.budget, email, request.body.password);
        takeBackFailure();
        return signIn(request, reply, signedIn);
      } catch (error) {
        if (!(error instanceof AppError && error.status === 401)) takeBackFailure();
        throw error;
      }
    },
  );

  app.post('/logout', async (request, reply) => {
    await accounts.logOut(request.budget, request.token);
    reply.clearCookie(COOKIE, cookieOptions(request));
    return reply.code(204).send();
  });

  app.get('/me', async (request) => request.user);

  const actor = ({ user, budget }: FastifyRequest): Actor => ({ user, budget });

  app.get('/boards', async (request) => boards.mine(actor(request)));

  app.post<{ Body: { name: string } }>('/boards', { schema: stringBody('name') }, async (request, reply) => {
    reply.code(201);
    return boards.create(actor(request), text(request.body.name, 'Name', 100));
  });

  app.get<{ Params: { id: string } }>('/boards/:id', async (request) =>
    boards.read(actor(request), pathId(request.params.id)),
  );

  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    '/boards/:id',
    { schema: stringBody('name') },
    async (request) => boards.rename(actor(request), pathId(request.params.id), text(request.body.name, 'Name', 100)),
  );

  app.delete<{ Params: { id: string } }>('/boards/:id', async (request, reply) => {
    await boards.delete(actor(request), pathId(request.params.id));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: { email: string } }>(
    '/boards/:id/members',
    { schema: stringBody('email') },
    async (request, reply) => {
      const email = emailAddress(request.body.email);
      // Counted whatever comes of it: each answer may tell who has signed up.
      limits.memberAdditions.take(addressOf(request));
      reply.code(201);
      return boards.addMember(actor(request), pathId(request.params.id), email);
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>('/boards/:id/members/:userId', async (request, reply) => {
    await boards.removeMember(actor(request), pathId(request.params.id), pathId(request.params.userId));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: { name: string } }>(
    '/boards/:id/lists',
    { schema: stringBody('name') },
    async (request, reply) => {
      reply.code(201);
      return boards.addList(actor(request), pathId(request.params.id), text(request.body.name, 'Name', 100));
    },
  );

  app.patch<{ Params: { id: string }; Body: { name?: string; position?: number } }>(
    '/lists/:id',
    {
      schema: {
        body: { type: 'object', properties: { name: { type: 'string' }, position: { type: 'integer', minimum: 0 } } },
      },
    },
    async (request) => {
      const { name, position } = request.body;
      const fields = { name: name === undefined ? undefined : text(name, 'Name', 100), position };
      return boards.editList(actor(request), pathId(request.params.id), fields);
    },
  );

  app.delete<{ Params: { id: string } }>('/lists/:id', async (request, reply) => {
    await boards.deleteList(actor(request), pathId(request.params.id));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: CardBody & { title: string } }>(
    '/lists/:id/cards',
    { schema: { body: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, ...CARD_FIELDS } } } },
    async (request, reply) => {
      reply.code(201);
      const fields = { ...cardFields(request.body), title: text(request.body.title, 'Title', 200) };
      return boards.addCard(actor(request), pathId(request.params.id), fields);
    },
  );

  app.patch<{ Params: { id: string }; Body: CardBody }>(
    '/cards/:id',
    { schema: { body: { type: 'object', properties: { title: { type: 'string' }, ...CARD_FIELDS } } } },
    async (request) => boards.editCard(actor(request), pathId(request.params.id), cardFields(request.body)),
  );

  app.delete<{ Params: { id: string } }>('/cards/:id', async (request, reply) => {
    await boards.deleteCard(actor(request), pathId(request.params.id));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: { listId: number; position: number } }>(
    '/cards/:id/move',
    {
      schema: {
        body: {
          type: 'object',
          required: ['listId', 'position'],
          properties: {
            listId: { type: 'integer', minimum: 1, maximum: MAX_ID },
            position: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
    async (request) => {
      const { listId, position } = request.body;
      return boards.moveCard(actor(request), pathId(request.params.id), listId, position);
    },
  );
};

/** An id from the address. Nothing has an id that is not a positive whole number. */
function pathId(value: string): number {
  if (!/^\d{1,10}$/.test(value) || Number(value) > MAX_ID) throw notFound();
  return Number(value);
}

/** The card fields that the body sends, checked and in the form they are stored. */
function cardFields({ title, description, dueDate, assigneeId }: CardBody): CardBody {
  const fields: CardBody = {};
  if (title !== undefined) fields.title = text(title, 'Title', 200);
  if (description !== undefined) fields.description = plainText(description, 'Description', 10_000);
  if (dueDate !== undefined) fields.dueDate = dueDate === null ? null : date(dueDate);
  if (assigneeId !== undefined) fields.assigneeId = assigneeId;
  return fields;
}

/** A trimmed, non-empty, plain text of at most `max` characters. */
function text(value: string, field: string, max: number): string {
  const trimmed = value.trim();
  if (!trimmed) throw badInput(`${field} is empty`);
  return plainText(trimmed, field, max);
}

function plainText(value: string, field: string, max: number): string {
  if ([...value].length > max) throw badInput(`${field} has more than ${max} characters`);
  // PostgreSQL cannot store a NUL character.
  if (value.includes('\0')) throw badInput(`${field} has a character that is not allowed`);
  return value;
}

/** A day of the calendar, such as 2027-03-01. PostgreSQL has no year 0. */
function date(value: string): string {
  const day = new Date(`${value}T00:00:00Z`);
  const real = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
  if (!real || value.startsWith('0000')) throw badInput('The due date is not a date such as 2027-03-01');
  return value;
}

function emailAddress(value: string): string {
  const email = text(value, 'Email', 254);
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw badInput('That is not an email address');
  return email;
}
