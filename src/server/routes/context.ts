import type { FastifyRequest } from "fastify";
import type { User } from "../../shared/types.js";
import type { Database } from "../db.js";
import { notFound } from "../errors.js";
import { requireUser } from "../sessions.js";
import { pathId } from "../validate.js";

/** The logged-in user and the id in the path, checked in that order. */
export async function userAndId(db: Database, request: FastifyRequest): Promise<{ user: User; id: number }> {
  const user = await requireUser(db, request);
  const id = pathId((request.params as { id: string }).id);
  if (id === null) throw notFound();
  return { user, id };
}
