'use client';

import type { Label } from '@/lib/types';

/** File types a source can be: the file pickers offer only these. */
export const ACCEPT = '.txt,.md,.markdown,.html,.htm,.json';

/** Call the local API. GET when no body is given; JSON or FormData POST otherwise. Throws the server's message on failure. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit =
    body === undefined
      ? { cache: 'no-store' }
      : body instanceof FormData
        ? { method: 'POST', body }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`/api/${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}

export type Tone = 'green' | 'amber' | 'red' | 'violet' | 'slate' | 'cyan';

/** What each verdict label means, in plain words, and how it is coloured. */
export const LABELS: Record<Label, { tone: Tone; help: string }> = {
  Supported: { tone: 'green', help: 'Relevant evidence supports the claim as scoped.' },
  'Partially supported': { tone: 'amber', help: 'Evidence supports only part of the claim, or a narrower version.' },
  Contradicted: { tone: 'red', help: 'Relevant evidence directly opposes the claim.' },
  'Mixed evidence': { tone: 'violet', help: 'Relevant findings conflict and the conflict is unresolved.' },
  'Insufficient evidence': { tone: 'slate', help: 'The supplied sources cannot establish the claim either way.' },
};

export function labelTone(label: string): Tone {
  return LABELS[label as Label]?.tone ?? 'slate';
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong';
}

export function relativeTime(iso: string) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
