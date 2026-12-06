/**
 * Content Security Policy for rendered pages. Scripts run only with this request's nonce ('strict-dynamic'
 * lets those scripts load the app's own chunks), so injected inline script cannot execute. Inline styles
 * stay allowed because React applies style attributes, which nonces cannot cover.
 */
export function pageCsp(nonce: string, { dev = false, https = false } = {}) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/** API responses and other non-page files never need to run or embed anything. */
export const LOCKED_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export function newNonce() {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}
