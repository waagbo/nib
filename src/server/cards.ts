import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { Card } from "../shared/types.js";
import { onBoard } from "./access.js";
import { requireLogin } from "./auth.js";
import type { Db } from "./db.js";
import { HttpError, notFound } from "./errors.js";
import { date, isId, line, longText, object, type Body } from "./input.js";
import { closeGaps, end, place, position } from "./order.js";

type Params = { id: string };

export const cardColumns = `c.id, c.list_id as "listId", c.title, c.description, c.due_date as "dueDate",
  c.assignee_id as "assigneeId", c.position`;

async function read(db: Db, id: number): Promise<Card> {
  return (await db.query<Card>(`select ${cardColumns} from cards c where c.id = $1`, [id])).rows[0];
}

/** Writes the fields that `body` has, and leaves the others. */
async function write(tx: pg.PoolClient, boardId: number, cardId: number, body: Body) {
  const changes: Record<string, unknown> = {};
  if (body.title !== undefined) changes.title = line(body.title, "Title", 200);
  if (body.description !== undefined) changes.description = longText(body.description, "Description", 10_000);
  if (body.dueDate !== undefined) changes.due_date = body.dueDate === null ? null : date(body.dueDate);
  if (body.assigneeId !== undefined) {
    if (body.assigneeId !== null) {
      const member =
        isId(body.assigneeId) &&
        (await tx.query("select 1 from members where board_id = $1 and user_id = $2", [boardId, body.assigneeId]))
          .rowCount;
      if (!member) throw new HttpError(400, "That person is not a member of the board");
    }
    changes.assignee_id = body.assigneeId;
  }

  const columns = Object.keys(changes);
  if (columns.length === 0) return;
  const set = columns.map((column, i) => `${column} = $${i + 2}`).join(", ");
  await tx.query(`update cards set ${set} where id = $1`, [cardId, ...Object.values(changes)]);
}

export function cardRoutes(app: FastifyInstance, pool: pg.Pool) {
  const preHandler = requireLogin(pool);

  app.post<{ Params: Params }>("/api/lists/:id/cards", { preHandler }, async (request, reply) => {
    const card = await onBoard(pool, request.user.id, "list", request.params.id, async ({ tx, board, id }) => {
      const body = object(request.body);
      const { rows } = await tx.query("insert into cards (list_id, title, position) values ($1, $2, $3) returning id", [
        id,
        line(body.title, "Title", 200),
        await end(tx, "cards", id),
      ]);
      await write(tx, board.id, rows[0].id, body);
      return read(tx, rows[0].id);
    });
    return reply.code(201).send(card);
  });

  app.patch<{ Params: Params }>("/api/cards/:id", { preHandler }, (request) =>
    onBoard(pool, request.user.id, "card", request.params.id, async ({ tx, board, id }) => {
      await write(tx, board.id, id, object(request.body));
      return read(tx, id);
    }),
  );

  app.post<{ Params: Params }>("/api/cards/:id/move", { preHandler }, (request) =>
    onBoard(pool, request.user.id, "card", request.params.id, async ({ tx, board, id }) => {
      const body = object(request.body);
      const to = position(body.position);
      const listId = body.listId;
      if (!isId(listId)) throw new HttpError(400, "Say which list the card goes to");
      const { rows } = await tx.query(
        `select l.board_id from lists l join members m on m.board_id = l.board_id
         where l.id = $1 and m.user_id = $2`,
        [listId, request.user.id],
      );
      if (!rows[0]) throw notFound();
      if (rows[0].board_id !== board.id) throw new HttpError(400, "A card cannot move to another board");

      const from = (await read(tx, id)).listId;
      await tx.query("update cards set list_id = $1 where id = $2", [listId, id]);
      await place(tx, "cards", listId, id, to);
      if (from !== listId) await closeGaps(tx, "cards", from);
      return read(tx, id);
    }),
  );

  app.delete<{ Params: Params }>("/api/cards/:id", { preHandler }, async (request, reply) => {
    await onBoard(pool, request.user.id, "card", request.params.id, async ({ tx, id }) => {
      const { listId } = await read(tx, id);
      await tx.query("delete from cards where id = $1", [id]);
      await closeGaps(tx, "cards", listId);
    });
    return reply.code(204).send();
  });
}
