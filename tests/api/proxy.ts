import net from 'node:net';

/** A TCP proxy in front of PostgreSQL, so that a test can make the database fail without touching it. */
export async function databaseProxy(databaseUrl: string) {
  const target = new URL(databaseUrl);
  const sockets = new Set<net.Socket>();
  let state: 'up' | 'down' | 'silent' = 'up';
  let cutOn: string | undefined;

  const dropAll = () => sockets.forEach((socket) => socket.destroy());

  const server = net.createServer((client) => {
    if (state === 'down') return client.destroy();
    const upstream = net.connect(Number(target.port || 5432), target.hostname);
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => {
        sockets.delete(socket);
        client.destroy();
        upstream.destroy();
      });
    }
    client.on('data', (chunk) => {
      if (cutOn && chunk.includes(cutOn)) {
        cutOn = undefined;
        client.destroy();
        upstream.destroy();
      } else if (state === 'up') upstream.write(chunk);
    });
    upstream.on('data', (chunk) => {
      if (state === 'up') client.write(chunk);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const url = new URL(databaseUrl);
  url.hostname = '127.0.0.1';
  url.port = String((server.address() as net.AddressInfo).port);

  return {
    url: url.href,
    up() {
      // Connections that lost bytes while silent are useless.
      if (state !== 'up') dropAll();
      state = 'up';
    },
    down() {
      state = 'down';
      dropAll();
    },
    /** Accepts connections and never answers. */
    silent() {
      state = 'silent';
    },
    /** Loses the connection just before a query that contains `text` reaches the database. */
    cutBefore(text: string) {
      cutOn = text;
    },
    /** True while a `cutBefore` has not happened yet. */
    get waitingToCut() {
      return cutOn !== undefined;
    },
    close() {
      dropAll();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
