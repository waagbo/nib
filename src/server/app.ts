import { createBoards } from './boards/boards.js';
import { openDatabase } from './db.js';
import { createServer } from './http/server.js';
import { createUsers } from './users/users.js';

export interface AppConfig {
  databaseUrl: string;
  port: number;
  trustProxy: boolean;
}

const RETRY_AFTER = 1_000;

/** Serves at once; `ready` resolves when the database has its tables. */
export async function startApp({ databaseUrl, port, trustProxy }: AppConfig) {
  const db = openDatabase(databaseUrl);
  let isReady = false;
  let closing = false;
  let timer: NodeJS.Timeout | undefined;

  const server = await createServer({
    users: createUsers(db),
    boards: createBoards(db),
    trustProxy,
    isReady: () => isReady,
  });
  const url = await server.listen({ port, host: '0.0.0.0' }).then(() => {
    const address = server.server.address();
    return `http://localhost:${typeof address === 'object' && address ? address.port : port}`;
  });

  const ready = new Promise<void>((resolve) => {
    let reported = '';
    const prepare = async () => {
      try {
        await db.migrate();
        isReady = true;
        resolve();
      } catch (error) {
        const message = (error as Error).message;
        if (message !== reported) console.error(`Cannot prepare the database, retrying: ${message}`);
        reported = message;
        if (!closing) timer = setTimeout(prepare, RETRY_AFTER);
      }
    };
    void prepare();
  });

  return {
    url,
    ready,
    async close() {
      closing = true;
      clearTimeout(timer);
      await server.close();
      await db.close();
    },
  };
}
