import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Boards } from '../boards/boards.js';
import { AppError } from '../errors.js';
import { SESSION_SECONDS, type Users } from '../users/users.js';
import * as input from './input.js';

const COOKIE = 'session';
type ById = { Params: { id: string } };

export function registerApi(app: FastifyInstance, users: Users, boards: Boards) {
  const cookieOptions = (request: FastifyRequest) => ({
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: request.protocol === 'https',
  });
  const setSession = (request: FastifyRequest, reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: SESSION_SECONDS });

  async function currentUser(request: FastifyRequest) {
    const token = request.cookies[COOKIE];
    const user = token ? await users.userForSession(token) : undefined;
    if (!user) throw new AppError(401, 'Log in first');
    return user;
  }

  app.post('/api/signup', async (request, reply) => {
    const body = input.object(request.body);
    const { user, token } = await users.signUp(
      input.text(body, 'name', 100),
      input.email(body),
      input.newPassword(body),
      request.ip,
    );
    setSession(request, reply, token).code(201);
    return user;
  });

  app.post('/api/login', async (request, reply) => {
    const { email, password } = input.credentials(input.object(request.body));
    const { user, token } = await users.logIn(email, password, request.ip);
    setSession(request, reply, token);
    return user;
  });

  app.post('/api/logout', async (request, reply) => {
    const token = request.cookies[COOKIE];
    if (token) await users.logOut(token);
    return reply.clearCookie(COOKIE, cookieOptions(request)).code(204).send();
  });

  app.get('/api/me', currentUser);

  app.get('/api/boards', async (request) => boards.listBoards((await currentUser(request)).id));

  app.post('/api/boards', async (request, reply) => {
    const user = await currentUser(request);
    const name = input.text(input.object(request.body), 'name', 100);
    reply.code(201);
    return boards.createBoard(user.id, name);
  });

  app.get<ById>('/api/boards/:id', async (request) => {
    const user = await currentUser(request);
    return boards.getBoard(user.id, input.pathId(request.params.id));
  });

  app.patch<ById>('/api/boards/:id', async (request) => {
    const user = await currentUser(request);
    const boardId = input.pathId(request.params.id);
    const name = input.text(input.object(request.body), 'name', 100);
    return boards.renameBoard(user.id, boardId, name);
  });

  app.delete<ById>('/api/boards/:id', async (request, reply) => {
    const user = await currentUser(request);
    await boards.deleteBoard(user.id, input.pathId(request.params.id));
    return reply.code(204).send();
  });

  app.post<ById>('/api/boards/:id/members', async (request, reply) => {
    const user = await currentUser(request);
    const boardId = input.pathId(request.params.id);
    const email = input.lookupEmail(input.object(request.body));
    reply.code(201);
    return boards.addMember(user.id, boardId, email);
  });

  app.delete<{ Params: { id: string; userId: string } }>('/api/boards/:id/members/:userId', async (request, reply) => {
    const user = await currentUser(request);
    const boardId = input.pathId(request.params.id);
    await boards.removeMember(user.id, boardId, input.pathId(request.params.userId));
    return reply.code(204).send();
  });

  app.post<ById>('/api/boards/:id/lists', async (request, reply) => {
    const user = await currentUser(request);
    const boardId = input.pathId(request.params.id);
    const name = input.text(input.object(request.body), 'name', 100);
    reply.code(201);
    return boards.addList(user.id, boardId, name);
  });

  app.patch<ById>('/api/lists/:id', async (request) => {
    const user = await currentUser(request);
    const listId = input.pathId(request.params.id);
    const body = input.object(request.body);
    if (!('name' in body) && !('position' in body)) throw new AppError(400, 'Send a name, a position or both');
    return boards.updateList(user.id, listId, {
      name: 'name' in body ? input.text(body, 'name', 100) : undefined,
      position: 'position' in body ? input.position(body) : undefined,
    });
  });

  app.delete<ById>('/api/lists/:id', async (request, reply) => {
    const user = await currentUser(request);
    await boards.deleteList(user.id, input.pathId(request.params.id));
    return reply.code(204).send();
  });

  /** The fields of a card that the body has. */
  function cardFields(body: input.Body) {
    return {
      title: 'title' in body ? input.text(body, 'title', 200) : undefined,
      description: 'description' in body ? input.description(body) : undefined,
      dueDate: 'dueDate' in body ? input.dueDate(body) : undefined,
      assigneeId: 'assigneeId' in body ? input.assigneeId(body) : undefined,
    };
  }

  app.post<ById>('/api/lists/:id/cards', async (request, reply) => {
    const user = await currentUser(request);
    const listId = input.pathId(request.params.id);
    const body = input.object(request.body);
    const title = input.text(body, 'title', 200);
    const fields = cardFields(body);
    reply.code(201);
    return boards.addCard(user.id, listId, { ...fields, title });
  });

  app.patch<ById>('/api/cards/:id', async (request) => {
    const user = await currentUser(request);
    const cardId = input.pathId(request.params.id);
    const fields = cardFields(input.object(request.body));
    if (Object.values(fields).every((value) => value === undefined)) {
      throw new AppError(400, 'Send a title, a description, a due date or an assignee');
    }
    return boards.updateCard(user.id, cardId, fields);
  });

  app.delete<ById>('/api/cards/:id', async (request, reply) => {
    const user = await currentUser(request);
    await boards.deleteCard(user.id, input.pathId(request.params.id));
    return reply.code(204).send();
  });

  app.post<ById>('/api/cards/:id/move', async (request) => {
    const user = await currentUser(request);
    const cardId = input.pathId(request.params.id);
    const body = input.object(request.body);
    return boards.moveCard(user.id, cardId, input.bodyId(body, 'listId'), input.position(body));
  });
}
