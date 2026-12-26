import type { FastifyRequest } from 'fastify';
import { HttpError } from './errors.js';

const hasNul = (value: unknown): boolean =>
  typeof value === 'string'
    ? value.includes('\u0000')
    : typeof value === 'object' && value !== null && Object.values(value).some(hasNul);

/** A `preValidation` hook. PostgreSQL can't store a NUL character in text, so refuse it in any field. */
export async function refuseNul(request: FastifyRequest) {
  if (hasNul(request.body)) throw new HttpError(400, 'text must not contain the NUL character');
}
