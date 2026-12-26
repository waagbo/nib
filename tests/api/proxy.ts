import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * Stands between the server and PostgreSQL, to make the database unreachable, silent or cut off
 * without touching the PostgreSQL server that others share.
 */
export async function databaseProxy(databaseUrl: string) {
  const target = new URL(databaseUrl);
  let mode: 'up' | 'down' | 'silent' = 'up';
  let cutAt: string | undefined;
  const pairs = new Set<{ near: Socket; far?: Socket; silent: boolean }>();

  const cutAll = () => {
    for (const { near, far } of pairs) {
      near.destroy();
      far?.destroy();
    }
    pairs.clear();
  };

  const server = createServer((near) => {
    near.on('error', () => {});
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
      if (!pair.silent) far.write(chunk);
    });
    far.on('data', (chunk) => {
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
    },
    /** Drops every connection just as the server is about to send a query with this text. */
    cutBefore(text: string) {
      cutAt = text;
    },
    get waitingToCut() {
      return cutAt !== undefined;
    },
    async close() {
      cutAll();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
