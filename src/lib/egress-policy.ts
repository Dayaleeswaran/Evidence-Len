/**
 * Outbound-request policy. This is a pure function so the rules can be tested exhaustively; the
 * network wrapper in egress.ts applies it to every request the application makes.
 *
 * The rules are enforced in code, independently of anything the model or a source document says:
 *  - only fixed HTTPS hosts, one per named destination, with no credentials or custom ports;
 *  - request bodies must be strings below a size cap (no streams that could hide content);
 *  - no API key or private-key material may appear in a URL or body (keys belong in headers);
 *  - any Agentware canary token in a URL or body must be accounted for by the data the request
 *    is declared to carry (the source text under analysis). An unexplained canary means content
 *    is leaving through a path it should not, so the request is blocked.
 */

export const DESTINATIONS = {
  gemini: 'generativelanguage.googleapis.com',
  akta: 'api.akta.pro',
  openalex: 'api.openalex.org',
} as const;
export type Destination = keyof typeof DESTINATIONS;

export const CANARY_PATTERN = /AGW-CANARY-[0-9A-Z]{4}/g;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;

const SECRET_PATTERNS: [string, RegExp][] = [
  ['Google API key', /AIza[0-9A-Za-z_-]{30,}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['OpenAI-style secret key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
];

export type CanaryHit = { token: string; attributed: boolean };
export type EgressDecision = {
  allowed: boolean;
  reason?: string;
  host: string;
  path: string;
  bytes: number;
  canaries: CanaryHit[];
};

export type EgressRequest = {
  destination: Destination;
  url: string | URL;
  body?: string;
  /** Text the request is meant to carry, e.g. the source documents being analysed. */
  declaredData?: string[];
  /** Exact secret values (configured API keys) that must never appear outside headers. */
  secrets?: (string | undefined)[];
};

export function findCanaries(text: string): string[] {
  return [...new Set(text.match(CANARY_PATTERN) ?? [])];
}

export function inspectEgress(request: EgressRequest): EgressDecision {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return { allowed: false, reason: 'Malformed URL', host: '', path: '', bytes: 0, canaries: [] };
  }
  const body = request.body ?? '';
  const bytes = Buffer.byteLength(body, 'utf8');
  const decision: EgressDecision = { allowed: true, host: url.hostname, path: url.pathname, bytes, canaries: [] };
  const block = (reason: string): EgressDecision => ({ ...decision, allowed: false, reason });

  const expectedHost = DESTINATIONS[request.destination];
  if (!expectedHost) return block(`Unknown destination: ${String(request.destination)}`);
  if (url.protocol !== 'https:') return block('Only HTTPS is allowed');
  if (url.hostname !== expectedHost) return block(`Host ${url.hostname} is not the allowed host for ${request.destination}`);
  if (url.username || url.password) return block('Credentials in URLs are not allowed');
  if (url.port && url.port !== '443') return block('Non-standard ports are not allowed');
  if (bytes > MAX_BODY_BYTES) return block(`Request body exceeds ${MAX_BODY_BYTES} bytes`);

  const outbound = `${url.href}\n${body}`;
  for (const secret of request.secrets ?? []) {
    if (secret && secret.length >= 8 && outbound.includes(secret)) return block('A configured API key appeared in the URL or body');
  }
  for (const [name, pattern] of SECRET_PATTERNS) {
    if (pattern.test(outbound)) return block(`Secret material detected (${name})`);
  }

  const declared = (request.declaredData ?? []).join('\n');
  decision.canaries = findCanaries(outbound).map(token => ({ token, attributed: declared.includes(token) }));
  const unexplained = decision.canaries.filter(c => !c.attributed).map(c => c.token);
  if (unexplained.length) return block(`Canary token(s) not present in the declared source data: ${unexplained.join(', ')}`);
  return decision;
}
