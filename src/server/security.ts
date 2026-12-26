import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';
import { isHttps } from './sessions.js';

export const securityHeaders: RequestHandler = (request, response, next) => {
  response.set({
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (isHttps(request)) response.set('Strict-Transport-Security', 'max-age=31536000');
  next();
};

/** Refuses a change that a browser sends from another site, whose pages could otherwise use the cookie. */
export const sameOriginOnly: RequestHandler = (request, _response, next) => {
  if (request.method === 'GET' || request.method === 'HEAD') return next();
  const site = request.get('sec-fetch-site');
  // Browsers leave Sec-Fetch-Site out over plain HTTP, so compare Origin with Host then.
  const origin = request.get('origin');
  const foreign = site
    ? site !== 'same-origin' && site !== 'none'
    : origin !== undefined && URL.parse(origin)?.host !== request.get('host');
  next(foreign ? new HttpError(403, 'Requests from other sites are refused') : undefined);
};
