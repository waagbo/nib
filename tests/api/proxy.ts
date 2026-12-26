import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * Stands between the server and PostgreSQL, to make the database unreachable, silent or cut off
 * without touching the PostgreSQL server that others share.
 */
export async function databaseProxy(databaseUrl: string) {
  const target = new URL(databaseUrl);
  let mode: 'up' | 'down' | 'silent' = 'up';
  let cutAt: string | undefined;
  let loseReplyAt: { text: string; how: 'drop' | 'silence' } | undefined;
  let keepOpen = false;
  const pairs = new Set<{ near: Socket; far?: Socket; silent: boolean }>();

  const cutAll = () => {
    for (const { near, far } of pairs) {
      near.destroy();
      far?.destroy();
    }
    pairs.clear();
  };

  // Half open, so that a goodbye from the server can be left unanswered.
  const server = createServer({ allowHalfOpen: true }, (near) => {
    near.on('error', () => {});
    near.on('end', () => void (keepOpen || near.end()));
    /** Set once the query whose reply must not arrive has gone to PostgreSQL. */
    let losing: 'drop' | 'silence' | undefined;
    if (mode === 'down') return void near.destroy();
    const pair: { near: Socket; far?: Socket; silent: boolean } = { near, silent: mode === 'silent' };
    pairs.add(pair);
    if (pair.silent) return void near.resume();
    const far = connect(Number(target.port || 5432), target.hostname);
    pair.far = far;
    far.on('error', () => near.destroy());
    near.on('close', () => far.destroy());
    far.on('close', () => near.destroy());
    near.on('data', (chunk) => {
      if (cutAt && chunk.includes(cutAt)) {
        cutAt = undefined;
        return cutAll();
      }
      // 'X' is the message that says goodbye.
      if (keepOpen && chunk[0] === 0x58) return;
      if (loseReplyAt && chunk.includes(loseReplyAt.text)) {
        losing = loseReplyAt.how;
        loseReplyAt = undefined;
      }
      if (!pair.silent) far.write(chunk);
    });
    far.on('data', (chunk) => {
      // PostgreSQL has answered, so it has done the work. The server never hears of it.
      if (losing === 'drop') return cutAll();
      if (losing === 'silence') pair.silent = true;
      if (!pair.silent) near.write(chunk);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const url = new URL(databaseUrl);
  url.hostname = '127.0.0.1';
  url.port = String((server.address() as AddressInfo).port);

  return {
    url: url.toString(),
    /** Every connection drops and new ones are refused. */
    down() {
      mode = 'down';
      cutAll();
    },
    /** Nothing answers: open connections go quiet for good, and so do new ones until `up`. */
    silent() {
      mode = 'silent';
      for (const pair of pairs) pair.silent = true;
    },
    up() {
      mode = 'up';
      cutAt = undefined;
      loseReplyAt = undefined;
      keepOpen = false;
    },
    /** Drops every connection just as the server is about to send a query with this text. */
    cutBefore(text: string) {
      cutAt = text;
    },
    get waitingToCut() {
      return cutAt !== undefined || loseReplyAt !== undefined;
    },
    /** PostgreSQL gets the query, but the connection drops, or goes quiet, instead of replying. */
    loseReplyTo(text: string, how: 'drop' | 'silence' = 'drop') {
      loseReplyAt = { text, how };
    },
    /** Connections stay open when the server says goodbye. */
    ignoreGoodbyes() {
      keepOpen = true;
    },
    async close() {
      cutAll();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
