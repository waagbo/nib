import { startServer } from '../support/server.ts';

export default async function setup() {
  // The built server, which also serves the built user interface.
  const server = await startServer(['dist/server/index.js']);
  process.env.BASE_URL = server.baseUrl;
  return server.stop;
}
