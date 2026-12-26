import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";

/**
 * A TCP proxy between the server and PostgreSQL, so that tests can make the
 * database go down, drop a connection or stop answering.
 */
/**
 * "cut": drop the connection before the statement arrives. "stall": never pass
 * anything on again. "lose-reply": the database runs it, and the server never
 * hears. "hold": keep it back until `release`.
 */
type Action = "cut" | "stall" | "lose-reply" | "hold";

export async function startProxy(targetUrl: string) {
  const target = new URL(targetUrl);
  const sockets = new Set<Socket>();
  let stalled = false;
  let trap: { text: string; action: Action; after?: string } | undefined;
  let release = () => {};

  const server: Server = createServer((client) => {
    const upstream = connect(Number(target.port || 5432), target.hostname);
    let dead = false;
    let loseReply = false;
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        upstream.destroy();
      });
    }
    client.on("data", (data) => {
      const sent = data.toString("latin1").toLowerCase();
      if (trap?.after && sent.includes(trap.after.toLowerCase())) trap.after = undefined;
      if (trap && !trap.after && sent.includes(trap.text.toLowerCase())) {
        const { action } = trap;
        trap = undefined;
        if (action === "cut") {
          client.destroy();
          upstream.destroy();
          return;
        }
        if (action === "stall") dead = true;
        if (action === "lose-reply") loseReply = true;
        if (action === "hold") {
          release = () => void upstream.write(data);
          return;
        }
      }
      if (!dead && !stalled) upstream.write(data);
    });
    upstream.on("data", (data) => {
      if (loseReply) {
        client.destroy();
        upstream.destroy();
        return;
      }
      if (!dead && !stalled) client.write(data);
    });
  });

  let port = 0;
  const listen = () =>
    new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  await listen();
  port = (server.address() as AddressInfo).port;

  const url = new URL(targetUrl);
  url.hostname = "127.0.0.1";
  url.port = String(port);

  const cut = () => sockets.forEach((socket) => socket.destroy());

  return {
    url: url.toString(),
    /** Refuse new connections and drop the open ones. */
    async down() {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      cut();
      await closed;
    },
    up: listen,
    /** Drop every open connection. New ones work. */
    cut,
    /** Accept bytes and never pass them on, until `resume`. */
    stall() {
      stalled = true;
    },
    resume() {
      stalled = false;
      cut();
    },
    /**
     * Act at the moment a statement containing `text` is sent, counting only
     * from the statement containing `after`. Happens once.
     */
    on(text: string, action: Action, { after }: { after?: string } = {}) {
      trap = { text, action, after };
    },
    /** Sends on what "hold" kept back. */
    release: () => release(),
    /** True when the statement set with `on` has been seen. */
    sprung: () => trap === undefined,
    async close() {
      if (server.listening) await this.down();
    },
  };
}
