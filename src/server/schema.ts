import type { FastifyRequest } from 'fastify';

/** Route options for a body with just these fields, all required. */
export const bodySchema = <Body>(properties: Record<keyof Body & string, object>) => ({
  schema: { body: { type: 'object', required: Object.keys(properties), additionalProperties: false, properties } },
});

/** Route options for a body with any of these fields, but no others, and those in `required`. */
export const optionalBodySchema = <Body>(
  properties: Record<keyof Body & string, object>,
  rules: { required?: (keyof Body & string)[]; minProperties?: number },
) => ({ schema: { body: { type: 'object', additionalProperties: false, properties, ...rules } } });

/** A date such as `2027-03-01` that exists, or null. PostgreSQL has no year 0. */
export const dateOrNull = { type: 'string', nullable: true, format: 'date', pattern: '^(?!0000)' };

/** Text that is not blank. */
export const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '\\S' });

/**
 * A `preValidation` hook. Names and titles are kept without surrounding spaces, so these are
 * dropped before the limits and the blank check apply.
 */
export async function trimNames(request: FastifyRequest) {
  const body = request.body as Record<string, unknown> | null | undefined;
  for (const field of ['name', 'title']) {
    const value = body?.[field];
    if (typeof value === 'string') body![field] = value.trim();
  }
}
