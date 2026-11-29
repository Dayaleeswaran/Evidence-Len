import { createHash } from 'node:crypto';
import { log, recordEgress, setEgressStatus } from './db';
import { DESTINATIONS, inspectEgress, type Destination } from './egress-policy';

export class EgressBlockedError extends Error {
  constructor(reason: string) {
    super(`Outbound request blocked by the egress guard: ${reason}`);
    this.name = 'EgressBlockedError';
  }
}

export type EgressContext = {
  purpose: string;
  runId?: string;
  projectId?: string;
  /** Text this request is meant to carry; canaries found in it are expected, any others block the request. */
  declaredData?: string[];
};

/**
 * The only way application code talks to the network. Each call is checked against the egress
 * policy and written to the ledger before anything is sent; blocked requests never reach fetch.
 * Redirects are always refused so an allowed host cannot bounce a request elsewhere.
 */
export async function guardedFetch(destination: Destination, url: string | URL, init: RequestInit & { body?: string }, context: EgressContext): Promise<Response> {
  const body = typeof init.body === 'string' ? init.body : init.body == null ? '' : null;
  if (body === null) throw new EgressBlockedError('Only string request bodies can be inspected');
  const decision = inspectEgress({
    destination,
    url,
    body,
    declaredData: context.declaredData,
    secrets: [process.env.GEMINI_API_KEY, process.env.AKTA_API_KEY],
  });
  const id = recordEgress({
    runId: context.runId ?? null,
    projectId: context.projectId ?? null,
    destination,
    purpose: context.purpose,
    host: decision.host,
    path: decision.path,
    bytes: decision.bytes,
    sha256: createHash('sha256').update(`${String(url)}\n${body}`).digest('hex'),
    canaries: decision.canaries,
    decision: decision.allowed ? 'allowed' : 'blocked',
    reason: decision.reason ?? null,
  });
  if (context.runId) {
    log(context.runId, 'egress', decision.allowed ? 'egress_allowed' : 'egress_blocked', { ledgerId: id, destination, host: decision.host, path: decision.path, bytes: decision.bytes, canaries: decision.canaries, reason: decision.reason });
  }
  if (!decision.allowed) throw new EgressBlockedError(decision.reason ?? 'policy violation');
  const response = await fetch(url, { ...init, redirect: 'error' });
  setEgressStatus(id, response.status);
  return response;
}

export { DESTINATIONS };
