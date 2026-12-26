/** Text with something other than spaces in it, and no NUL, which PostgreSQL cannot store. */
export const requiredText = { type: 'string', pattern: '^[^\\u0000]*[^\\s\\u0000][^\\u0000]*$' } as const;

/** A JSON object body in which all the given properties are required. */
export function bodyOf(properties: Record<string, object>) {
  return { body: { type: 'object', required: Object.keys(properties), properties } };
}
