/** What each answer tells the browser to allow, and the page of the web app, which needs a nonce. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyReply } from 'fastify';

/** Only this server's own files run. The one `<style>` element that drag and drop adds carries the nonce. */
export function securityHeaders(nonce?: string) {
  const directives = [
    "default-src 'none'",
    "script-src 'self'",
    nonce ? `style-src 'self' 'nonce-${nonce}'` : "style-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return { 'content-security-policy': directives.join('; '), 'x-content-type-options': 'nosniff' };
}

export function webPage(webRoot: string) {
  const [before, after, ...more] = readFileSync(path.join(webRoot, 'index.html'), 'utf8').split('__CSP_NONCE__');
  if (after === undefined || more.length) throw new Error('index.html needs exactly one place for the nonce');
  return (reply: FastifyReply) => {
    const nonce = randomBytes(18).toString('base64');
    return (
      reply
        .headers(securityHeaders(nonce))
        // A stored page would have the nonce of an older answer.
        .header('cache-control', 'no-store')
        .type('text/html; charset=utf-8')
        .send(before + nonce + after)
    );
  };
}
