import net from 'node:net';

/** Stands between the server and PostgreSQL, to break the connection in the ways a network can. */
export async function startProxy(databaseUrl: string) {
  const target = new URL(databaseUrl);
  const sockets = new Set<net.Socket>();
  let mode: 'up' | 'down' | 'stalled' = 'up';

  const server = net.createServer((incoming) => {
    if (mode === 'down') return void incoming.destroy();
    const outgoing = net.connect(Number(target.port || 5432), target.hostname);
    for (const [from, to] of [
      [incoming, outgoing],
      [outgoing, incoming],
    ] as const) {
      sockets.add(from);
      from.on('data', (data) => mode === 'up' && to.write(data));
      from.on('error', () => {});
      from.on('close', () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const url = new URL(databaseUrl);
  url.hostname = '127.0.0.1';
  url.port = String((server.address() as net.AddressInfo).port);
  const cut = () => sockets.forEach((socket) => socket.destroy());

  return {
    url: url.toString(),
    up() {
      mode = 'up';
    },
    /** Drops every connection and accepts no new one. */
    down() {
      mode = 'down';
      cut();
    },
    /** Keeps the connections open, and lets nothing through. */
    stall() {
      mode = 'stalled';
    },
    cut,
    async close() {
      cut();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
