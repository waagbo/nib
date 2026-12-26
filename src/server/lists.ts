import { Router } from "express";
import type pg from "pg";
import { boardAccess, boardNotFound, listAccess, listNotFound, withBoardLocked } from "./access.js";
import { cardsOn } from "./cards.js";
import { ApiError } from "./errors.js";
import { textField } from "./input.js";

interface List {
  id: number;
  name: string;
  position: number;
}

const listColumns = "id, name, position";

/** The Lists of a Board, in order, as they are shown on it. */
export async function listsOn(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<List>(`select ${listColumns} from lists where board_id = $1 order by position`, [
    boardId,
  ]);
  const cards = await cardsOn(pool, boardId);
  return rows.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) }));
}

export function listRoutes(pool: pg.Pool) {
  const router = Router();
  const requireBoard = boardAccess(pool);
  const requireList = listAccess(pool);

  router.post("/boards/:id/lists", async (req, res) => {
    const { board, user } = await requireBoard(req);
    const name = listName(req.body);
    const list = await withBoardLocked(pool, board.id, user.id, boardNotFound, async (client) => {
      const { rows } = await client.query<List>(
        `insert into lists (board_id, name, position)
         select $1, $2, count(*) from lists where board_id = $1
         returning ${listColumns}`,
        [board.id, name],
      );
      return rows[0]!;
    });
    res.status(201).json(list);
  });

  /** As it is now that no one else can move it. It may have been deleted since it was looked up. */
  async function currentList(client: pg.PoolClient, id: number) {
    const { rows } = await client.query<List>(`select ${listColumns} from lists where id = $1`, [id]);
    if (!rows[0]) throw listNotFound();
    return rows[0];
  }

  router.patch("/lists/:id", async (req, res) => {
    const {
      list: { id, boardId },
      user,
    } = await requireList(req);
    const { name, position } = listChanges(req.body);
    const changed = await withBoardLocked(pool, boardId, user.id, listNotFound, async (client) => {
      const list = await currentList(client, id);
      let target = list.position;
      if (position !== undefined) {
        const { rows } = await client.query<{ last: number }>(
          "select count(*)::integer - 1 as last from lists where board_id = $1",
          [boardId],
        );
        target = Math.min(position, rows[0]!.last);
        // The Lists between the old place and the new one each shift towards the old one.
        const [from, to, shift] = target < list.position ? [target, list.position, 1] : [list.position, target, -1];
        await client.query(
          `update lists set position = position + $4
            where board_id = $1 and position between $2 and $3 and id <> $5`,
          [boardId, from, to, shift, id],
        );
      }
      const { rows } = await client.query<List>(
        `update lists set name = $2, position = $3 where id = $1 returning ${listColumns}`,
        [id, name ?? list.name, target],
      );
      return rows[0]!;
    });
    res.json(changed);
  });

  router.delete("/lists/:id", async (req, res) => {
    const {
      list: { id, boardId },
      user,
    } = await requireList(req);
    await withBoardLocked(pool, boardId, user.id, listNotFound, async (client) => {
      const { position } = await currentList(client, id);
      await client.query("delete from lists where id = $1", [id]);
      await client.query("update lists set position = position - 1 where board_id = $1 and position > $2", [
        boardId,
        position,
      ]);
    });
    res.status(204).end();
  });

  return router;
}

/** What a request asks to change about a List. What it leaves out stays as it is. */
function listChanges(body: unknown) {
  const { name, position } = (body ?? {}) as Record<string, unknown>;
  if (name === undefined && position === undefined) throw new ApiError(400, "Give a new name or position");
  if (position !== undefined && !(typeof position === "number" && Number.isInteger(position) && position >= 0)) {
    throw new ApiError(400, "The position must be a whole number, 0 or more");
  }
  return { name: name === undefined ? undefined : listName(body), position };
}

function listName(body: unknown) {
  const name = textField(body, "name").trim();
  if (!name) throw new ApiError(400, "Enter a name for the list");
  return name;
}
