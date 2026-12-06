import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Hosting rules. By default EvidenceLens is a single-user local app and accepts loopback requests only.
 * Setting EVIDENCELENS_HOSTED=1 (for example on Render) additionally allows the deployment's own public
 * hostname, optionally behind the access password set in EVIDENCELENS_ACCESS_PASSWORD.
 */
type Env = Record<string, string | undefined>;

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

export function isHosted(env: Env = process.env) {
  return env.EVIDENCELENS_HOSTED === '1';
}

/** Public hostnames this deployment answers on: Render's own hostname plus any listed explicitly. */
export function hostedHostnames(env: Env = process.env): string[] {
  if (!isHosted(env)) return [];
  const listed = (env.EVIDENCELENS_ALLOWED_HOSTS ?? '').split(',');
  return [env.RENDER_EXTERNAL_HOSTNAME ?? '', ...listed].map(h => h.trim().toLowerCase()).filter(Boolean);
}

/**
 * Throws unless the request's Host is loopback or, in hosted mode, one of the deployment's hostnames,
 * and unless any Origin header names that same site. Blocks DNS rebinding and cross-site requests.
 */
export function checkRequestOrigin(headers: Headers, env: Env = process.env) {
  const host = headers.get('host'); if (!host) throw new Error('Missing Host header');
  let target: URL;
  try { target = new URL(`http://${host}`); } catch { throw new Error('Invalid Host header'); }
  if (target.username || target.password || target.pathname !== '/') throw new Error('Invalid Host header');
  const loopback = LOOPBACK.includes(target.hostname);
  if (!loopback && !hostedHostnames(env).includes(target.hostname)) {
    throw new Error(isHosted(env) ? 'This deployment does not answer on that hostname' : 'This single-user application accepts localhost requests only');
  }
  // Behind a hosting proxy the browser speaks HTTPS even though the app itself sees plain HTTP.
  const scheme = !loopback && headers.get('x-forwarded-proto') !== 'http' ? 'https' : 'http';
  const origin = headers.get('origin');
  if (origin && origin !== `${scheme}://${host}`) throw new Error('Cross-origin requests are not allowed');
  if (headers.get('sec-fetch-site') === 'cross-site') throw new Error('Cross-site requests are not allowed');
}

export type AccessDecision = 'allow' | 'challenge' | 'misconfigured';

/**
 * Optional access password for hosted mode. With no EVIDENCELENS_ACCESS_PASSWORD the hosted demo is open
 * to anyone with the URL. With one set, every request needs HTTP Basic credentials whose password matches
 * it (any user name); a password under 8 characters is refused as too weak and nothing is served.
 * Local mode is unaffected.
 */
export function accessDecision(authorization: string | null, env: Env = process.env): AccessDecision {
  if (!isHosted(env)) return 'allow';
  const expected = env.EVIDENCELENS_ACCESS_PASSWORD ?? '';
  if (!expected) return 'allow';
  if (expected.length < 8) return 'misconfigured';
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(authorization ?? '');
  if (!match) return 'challenge';
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const password = decoded.slice(decoded.indexOf(':') + 1);
  // Compare fixed-length digests so neither the length nor the content leaks through timing.
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return decoded.includes(':') && timingSafeEqual(digest(password), digest(expected)) ? 'allow' : 'challenge';
}
