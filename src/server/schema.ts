/** Route options for a body with just these fields, all required. */
export const bodySchema = <Body>(properties: Record<keyof Body & string, object>) => ({
  schema: { body: { type: 'object', required: Object.keys(properties), additionalProperties: false, properties } },
});

/** Text that is not blank. */
export const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '\\S' });
