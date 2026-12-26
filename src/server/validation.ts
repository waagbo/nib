import type { FastifyError } from 'fastify';

const email = 'enter an email address, such as name@example.com';
const date = 'enter a date that exists, or none';

/**
 * What to tell a person whose form was refused. Answers nothing for what no form can send, such as
 * an unknown field or a wrong type, which keeps the validator's own words.
 */
export function inWords({ validation }: FastifyError): string | undefined {
  const problem = validation?.[0];
  const field = problem?.instancePath.slice(1);
  if (!problem || !field) return;
  const { keyword, params } = problem;
  // A pattern stands for "not blank" everywhere but on these two.
  if (field === 'dueDate') return keyword === 'pattern' || keyword === 'format' ? date : undefined;
  if (keyword === 'pattern') return field === 'email' ? email : `the ${field} can’t be blank`;
  if (keyword === 'minLength') return `the ${field} needs at least ${params.limit} characters`;
  if (keyword === 'maxLength') return `the ${field} can have at most ${params.limit} characters`;
}
