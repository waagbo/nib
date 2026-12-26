import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/** Stands between the app and PostgreSQL, so a test can lose the database or make it go silent. */
export async function databaseProxy(databaseUrl: string) {
  const target = new URL(databaseUrl);
  const sockets = new Set<Socket>();
  let mode: 'up' | 'down' | 'silent' = 'up';
  let cutAt: string | undefined;

  const server = createServer((client) => {
    client.on('error', () => {});
    sockets.add(client);
    if (mode === 'down') return client.destroy();
    const upstream = connect(Number(target.port || 5432), target.hostname);
    sockets.add(upstream);
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
    client.on('data', (data) => {
      if (cutAt && data.includes(cutAt)) {
        cutAt = undefined;
        client.destroy();
      } else if (mode !== 'silent') upstream.write(data);
    });
    upstream.on('data', (data) => mode !== 'silent' && client.write(data));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const url = new URL(databaseUrl);
  url.hostname = '127.0.0.1';
  url.port = String((server.address() as AddressInfo).port);
  const drop = () => {
    for (const socket of sockets) socket.destroy();
    sockets.clear();
  };
  return {
    url: url.toString(),
    /** The server is gone: open connections break and new ones are refused. */
    down() { mode = 'down'; drop(); },
    /** Connections stay open, but no answer ever comes. */
    silent() { mode = 'silent'; },
    up() { mode = 'up'; drop(); },
    /** Breaks the connection that next sends this SQL, before the database gets it. */
    cutAt(sql: string) { cutAt = sql; },
    close() { drop(); server.close(); },
  };
}
