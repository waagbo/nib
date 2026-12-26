import type { FastifySchema, FastifySchemaValidationError } from "fastify";

/** A text that is not blank. */
export const text = { type: "string", pattern: "\\S" } as const;

export function body(required: string[], properties: Record<string, object>): FastifySchema {
  return { body: { type: "object", required, properties } };
}

/** Says what is wrong with a body in words that a screen can show. */
export function describeInvalid(errors: FastifySchemaValidationError[]): Error {
  const [error] = errors;
  const field = error!.instancePath.slice(1) || String(error!.params.missingProperty ?? "");
  if (!field) return new Error("The request body must be an object");
  switch (error!.keyword) {
    case "required":
    case "pattern":
      return new Error(`${field} is required`);
    case "minLength":
      if (error!.params.limit === 1) return new Error(`${field} is required`);
      return new Error(`${field} must have at least ${error!.params.limit} characters`);
    case "maxLength":
      return new Error(`${field} is too long`);
    case "type":
      return new Error(`${field} must be ${String(error!.params.type).startsWith("string") ? "text" : "a number"}`);
    default:
      return new Error(`${field} is not valid`);
  }
}
