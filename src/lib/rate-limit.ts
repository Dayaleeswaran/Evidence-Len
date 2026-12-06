/**
 * In-memory sliding-window limits for the hosted demo. Each costly action has a per-client limit and a
 * limit for the whole deployment, so no single visitor, and no crowd of visitors, can exhaust the
 * owner's Gemini quota or fill the disk. Local single-user use is never limited.
 */
import { isHosted } from './hosting';

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly headers: Record<string, string> = {}) {
    super(message);
  }
}

export type Action = 'analysis' | 'news-search' | 'create-project' | 'add-source';

type Rule = { perClient: number; total: number };
const HOUR = 60 * 60 * 1000;

/** Hourly limits. Analyses call Gemini, so they are the tightest. */
export const LIMITS: Record<Action, Rule> = {
  'analysis': { perClient: 6, total: 30 },
  'news-search': { perClient: 20, total: 100 },
  'create-project': { perClient: 10, total: 60 },
  'add-source': { perClient: 40, total: 300 },
};

const NAMES: Record<Action, string> = {
  'analysis': 'analyses',
  'news-search': 'news searches',
  'create-project': 'new projects',
  'add-source': 'added sources',
};

export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly limits: Record<Action, Rule> = LIMITS, private readonly windowMs = HOUR) {}

  /** Records one use of `action` by `client`, or throws a 429 HttpError if either limit is reached. */
  take(action: Action, client: string, now = Date.now()) {
    const rule = this.limits[action];
    const own = this.recent(`${action}:${client}`, now);
    const all = this.recent(action, now);
    const full = own.length >= rule.perClient ? own : all.length >= rule.total ? all : null;
    if (full) {
      const retry = Math.max(1, Math.ceil((full[0] + this.windowMs - now) / 1000));
      const who = full === own ? 'from your connection' : 'on this demo';
      throw new HttpError(429, `Too many ${NAMES[action]} ${who} in the last hour. Try again in ${Math.ceil(retry / 60)} min.`, { 'Retry-After': String(retry) });
    }
    own.push(now);
    all.push(now);
  }

  private recent(key: string, now: number) {
    const list = (this.hits.get(key) ?? []).filter(time => now - time < this.windowMs);
    this.hits.set(key, list);
    return list;
  }
}

const globals = globalThis as unknown as { evidenceLensLimiter?: RateLimiter };
const shared = (globals.evidenceLensLimiter ??= new RateLimiter());

/**
 * Identifies the visitor. Behind Render's proxy the last X-Forwarded-For entry is the address Render
 * itself saw; earlier entries come from the client and could be forged, so they are ignored.
 */
export function clientKey(headers: Headers) {
  const forwarded = headers.get('x-forwarded-for')?.split(',').map(part => part.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? 'direct';
}

/** Applies the hosted limits to one request. Does nothing for local use. */
export function limitHosted(action: Action, headers: Headers, env: Record<string, string | undefined> = process.env, limiter = shared) {
  if (!isHosted(env)) return;
  limiter.take(action, clientKey(headers));
}
