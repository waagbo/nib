import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyRequest } from 'fastify';
import pg from 'pg';
import type { Boards } from '../boards/boards.js';
import { AppError } from '../errors.js';
import type { Users } from '../users/users.js';
import { registerApi } from './api.js';

const WEB_ROOT = fileURLToPath(new URL('../../../dist/web/', import.meta.url));

interface Options {
  users: Users;
  boards: Boards;
  trustProxy: boolean;
  isReady: () => boolean;
}

/** A browser says where a request comes from. A caller that says nothing is not a browser. */
function fromAnotherOrigin(request: FastifyRequest) {
  const site = request.headers['sec-fetch-site'];
  if (site) return site !== 'same-origin' && site !== 'none';
  const origin = request.headers.origin;
  return origin !== undefined && origin !== `${request.protocol}://${request.host}`;
}

/** PostgreSQL's own errors for a lost, refused, overloaded or cancelled connection. */
const UNAVAILABLE = /^(08|53|57|25P03)/;

function isUnavailable(error: unknown) {
  if (error instanceof pg.DatabaseError) return UNAVAILABLE.test(error.code ?? '');
  // What is left is a failed connection or a timeout, unless it is our own mistake.
  return !(error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError);
}

export async function createServer({ users, boards, trustProxy, isReady }: Options) {
  // One proxy is believed, so a caller cannot add addresses of its own in front of it.
  const app = Fastify({ trustProxy: trustProxy && ((_address, hop) => hop === 0) });
  await app.register(cookie);

  app.removeAllContentTypeParsers();
  app.addContentTypeParser('application/json', { parseAs: 'string' }, app.getDefaultJsonParser('error', 'error'));

  app.addHook('onRequest', async (request) => {
    // Every change, however its address is written.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && fromAnotherOrigin(request)) {
      throw new AppError(403, 'Requests from another origin are refused');
    }
    // The route that matched: the address as sent may be an encoded form of it.
    if (request.routeOptions.url?.startsWith('/api/') && !isReady()) throw new AppError(503, 'The server is not ready, try again soon');
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) return reply.code(error.status).send({ error: error.message });
    const status = error.statusCode;
    if (status && status < 500) {
      const message = status === 415 ? 'The body must be JSON' : 'The request is not valid';
      return reply.code(status).send({ error: message });
    }
    console.error(`${request.method} ${request.routeOptions.url}: ${error.message}`);
    return isUnavailable(error)
      ? reply.code(503).send({ error: 'The database is not available, try again soon' })
      : reply.code(500).send({ error: 'Something went wrong on the server' });
  });

  registerApi(app, users, boards);

  const hasWeb = existsSync(WEB_ROOT);
  if (hasWeb) await app.register(fastifyStatic, { root: WEB_ROOT });

  // Every other page address is the web app's to show.
  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === 'GET' && !/^\/(api|assets)(\/|$)/.test(request.url);
    if (isPage && hasWeb) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
