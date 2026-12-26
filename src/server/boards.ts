import { Router, type Request } from "express";
import type pg from "pg";
import { ApiError } from "./errors.js";
import { idParam, textField } from "./input.js";
import { sessions, type User } from "./sessions.js";

interface Board {
  id: number;
  name: string;
  ownerId: number;
}

const boardColumns = `boards.id, boards.name, boards.owner_id as "ownerId"`;

/** The Boards that the User given as $1 is a Member of. No other Board exists for them. */
const memberBoards = `
  select ${boardColumns}
    from boards join board_members on board_members.board_id = boards.id
   where board_members.user_id = $1`;

export function boardRoutes(pool: pg.Pool) {
  const router = Router();
  const session = sessions(pool);

  router.get("/boards", async (req, res) => {
    const user = await session.requireUser(req);
    const { rows } = await pool.query<Board>(
      `${memberBoards} order by boards.id`,
      [user.id],
    );
    res.json(rows);
  });

  router.post("/boards", async (req, res) => {
    const user = await session.requireUser(req);
    const name = boardName(req.body);
    // One statement, so that a Board never exists without its Owner as a Member.
    const { rows } = await pool.query<Board>(
      `with board as (
         insert into boards (name, owner_id) values ($1, $2) returning ${boardColumns}
       ), membership as (
         insert into board_members (board_id, user_id) select id, $2 from board
       )
       select * from board`,
      [name, user.id],
    );
    res.status(201).json(rows[0]);
  });

  /** The Board, for a Member of it. To anyone else it does not exist. */
  async function requireBoard(req: Request) {
    const user = await session.requireUser(req);
    const { rows } = await pool.query<Board>(
      `${memberBoards} and boards.id = $2`,
      [user.id, idParam(req.params.id)],
    );
    const board = rows[0];
    if (!board) throw notFound();
    return { board, user };
  }

  router.get("/boards/:id", async (req, res) => {
    const { board } = await requireBoard(req);
    const { rows: members } = await pool.query<User>(
      `select users.id, users.name, users.email
         from board_members join users on users.id = board_members.user_id
        where board_members.board_id = $1
        order by users.name, users.id`,
      [board.id],
    );
    res.json({ ...board, members, lists: [] });
  });

  router.post("/boards/:id/members", async (req, res) => {
    const { board } = await requireBoard(req);
    const email = textField(req.body, "email").trim();
    if (!email) throw new ApiError(400, "Enter an email address");
    const { rows } = await pool.query<User>("select id, name, email from users where lower(email) = lower($1)", [email]);
    const added = rows[0];
    if (!added) throw new ApiError(404, "No user with that email");
    const { rowCount } = await pool.query(
      "insert into board_members (board_id, user_id) values ($1, $2) on conflict do nothing",
      [board.id, added.id],
    );
    if (!rowCount) throw new ApiError(409, "That user is already a member");
    res.status(201).json(added);
  });

  // A Member leaves by removing themselves.
  router.delete("/boards/:id/members/:userId", async (req, res) => {
    const { board, user } = await requireBoard(req);
    const userId = idParam(req.params.userId);
    if (userId === board.ownerId) throw new ApiError(403, "The owner cannot leave or be removed");
    if (userId !== user.id && board.ownerId !== user.id) {
      throw new ApiError(403, "Only the owner can remove other members");
    }
    const { rowCount } = await pool.query("delete from board_members where board_id = $1 and user_id = $2", [
      board.id,
      userId,
    ]);
    if (!rowCount) throw new ApiError(404, "That user is not a member");
    res.status(204).end();
  });

  router.patch("/boards/:id", async (req, res) => {
    const { board } = await requireBoard(req);
    const { rows } = await pool.query<Board>(`update boards set name = $2 where id = $1 returning ${boardColumns}`, [
      board.id,
      boardName(req.body),
    ]);
    // Deleted since it was looked up.
    if (!rows[0]) throw notFound();
    res.json(rows[0]);
  });

  router.delete("/boards/:id", async (req, res) => {
    const { board, user } = await requireBoard(req);
    if (board.ownerId !== user.id) throw new ApiError(403, "Only the owner can delete the board");
    await pool.query("delete from boards where id = $1", [board.id]);
    res.status(204).end();
  });

  return router;
}

const notFound = () => new ApiError(404, "Board not found");

function boardName(body: unknown) {
  const name = textField(body, "name").trim();
  if (!name) throw new ApiError(400, "Enter a name for the board");
  return name;
}
