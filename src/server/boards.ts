import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { Board, BoardContents, Card, List, User } from "../shared/types.js";
import { onBoard } from "./access.js";
import { requireLogin } from "./auth.js";
import { cardColumns } from "./cards.js";
import { transaction, type Db } from "./db.js";
import { HttpError, notFound } from "./errors.js";
import { emailAddress, id, line, object } from "./input.js";

type Params = { id: string; userId: string };

async function contents(db: Db, board: Board): Promise<BoardContents> {
  const members = await db.query<User>(
    `select u.id, u.name, u.email from members m join users u on u.id = m.user_id
     where m.board_id = $1 order by m.joined`,
    [board.id],
  );
  const lists = await db.query<List>("select id, name, position from lists where board_id = $1 order by position", [
    board.id,
  ]);
  const cards = await db.query<Card>(
    `select ${cardColumns} from cards c join lists l on l.id = c.list_id where l.board_id = $1 order by c.position`,
    [board.id],
  );
  return {
    ...board,
    members: members.rows,
    lists: lists.rows.map((list) => ({ ...list, cards: cards.rows.filter((card) => card.listId === list.id) })),
  };
}

export function boardRoutes(app: FastifyInstance, pool: pg.Pool) {
  const preHandler = requireLogin(pool);

  app.get("/api/boards", { preHandler }, async (request) => {
    const { rows } = await pool.query<Board>(
      `select b.id, b.name, b.owner_id as "ownerId" from boards b join members m on m.board_id = b.id
       where m.user_id = $1 order by b.id`,
      [request.user.id],
    );
    return rows;
  });

  app.post("/api/boards", { preHandler }, async (request, reply) => {
    const name = line(object(request.body).name, "Name", 100);
    const board = await transaction(pool, async (tx) => {
      const { rows } = await tx.query<Board>(
        `insert into boards (name, owner_id) values ($1, $2) returning id, name, owner_id as "ownerId"`,
        [name, request.user.id],
      );
      await tx.query("insert into members (board_id, user_id) values ($1, $2)", [rows[0].id, request.user.id]);
      return rows[0];
    });
    return reply.code(201).send(board);
  });

  app.get<{ Params: Params }>("/api/boards/:id", { preHandler }, (request) =>
    onBoard(pool, request.user.id, "board", request.params.id, ({ tx, board }) => contents(tx, board)),
  );

  app.patch<{ Params: Params }>("/api/boards/:id", { preHandler }, (request) =>
    onBoard(pool, request.user.id, "board", request.params.id, async ({ tx, board, ownerOnly }) => {
      ownerOnly();
      const name = line(object(request.body).name, "Name", 100);
      await tx.query("update boards set name = $1 where id = $2", [name, board.id]);
      return { ...board, name };
    }),
  );

  app.delete<{ Params: Params }>("/api/boards/:id", { preHandler }, async (request, reply) => {
    await onBoard(pool, request.user.id, "board", request.params.id, async ({ tx, board, ownerOnly }) => {
      ownerOnly();
      await tx.query("delete from boards where id = $1", [board.id]);
    });
    return reply.code(204).send();
  });

  app.post<{ Params: Params }>("/api/boards/:id/members", { preHandler }, async (request, reply) => {
    const invited = await onBoard(pool, request.user.id, "board", request.params.id, async (access) => {
      const { tx, board } = access;
      access.ownerOnly();
      const email = emailAddress(object(request.body).email);
      const { rows } = await tx.query<User>("select id, name, email from users where email = $1", [email]);
      if (!rows[0]) throw new HttpError(400, "There is no account with this email");
      const added = await tx.query("insert into members (board_id, user_id) values ($1, $2) on conflict do nothing", [
        board.id,
        rows[0].id,
      ]);
      if (!added.rowCount) throw new HttpError(409, `${rows[0].name} is already a member`);
      return rows[0];
    });
    return reply.code(201).send(invited);
  });

  app.delete<{ Params: Params }>("/api/boards/:id/members/:userId", { preHandler }, async (request, reply) => {
    await onBoard(pool, request.user.id, "board", request.params.id, async ({ tx, board, ownerOnly }) => {
      const leaving = id(request.params.userId);
      // Anyone may remove themselves.
      if (leaving !== request.user.id) ownerOnly();
      if (leaving === board.ownerId) throw new HttpError(400, "The owner cannot leave the board");
      const removed = await tx.query("delete from members where board_id = $1 and user_id = $2", [board.id, leaving]);
      if (!removed.rowCount) throw notFound();
      await tx.query(
        `update cards c set assignee_id = null from lists l
         where l.id = c.list_id and l.board_id = $1 and c.assignee_id = $2`,
        [board.id, leaving],
      );
    });
    return reply.code(204).send();
  });
}
