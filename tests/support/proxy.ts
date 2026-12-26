import { connect, createServer, type AddressInfo, type Socket } from "node:net";

/**
 * A network between the server and the database that a test can break.
 * `cut` refuses and drops connections; `freeze` keeps them open and silent.
 */
export async function startProxy() {
  let mode: "up" | "cut" | "frozen" = "up";
  let target = { host: "localhost", port: 5432 };
  let dropAfter: string | null = null;
  let vanishAt: string | null = null;
  const sockets = new Set<Socket>();
  const drop = () => sockets.forEach((socket) => socket.destroy());

  const server = createServer((client) => {
    if (mode === "cut") return client.destroy();
    const database = connect(target.port, target.host);
    for (const socket of [client, database]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => { sockets.delete(socket); });
    }
    let vanished = false;
    client.on("close", () => { if (!vanished) database.destroy(); });
    database.on("close", () => client.destroy());
    client.on("data", (data) => {
      if (mode !== "up") return;
      if (dropAfter && data.includes(dropAfter)) return drop();
      if (vanishAt && data.includes(vanishAt)) {
        vanishAt = null;
        vanished = true;
        return client.destroy();
      }
      database.write(data);
    });
    database.on("data", (data) => { if (mode === "up") client.write(data); });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    /** The same database, reached through the proxy. */
    wrap(databaseUrl: string) {
      const url = new URL(databaseUrl);
      target = { host: url.hostname, port: Number(url.port || 5432) };
      url.hostname = "127.0.0.1";
      url.port = String((server.address() as AddressInfo).port);
      return url.toString();
    },
    cut() { mode = "cut"; drop(); },
    freeze() { mode = "frozen"; },
    restore() { if (mode === "frozen") drop(); mode = "up"; dropAfter = null; vanishAt = null; },
    /** Loses the connection at the first statement holding `text`. */
    dropAt(text: string) { dropAfter = text; },
    /**
     * At the first statement holding `text`, the server loses its connection and
     * the database is not told: it keeps its end open, as when a cable is pulled.
     */
    vanishAt(text: string) { vanishAt = text; },
    close() { drop(); server.close(); },
  };
}
