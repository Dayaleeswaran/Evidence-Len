import { NextResponse, type NextRequest } from 'next/server';
import { checkRequestOrigin } from '@/lib/hosting';
import { errorResponse } from './http';

export type RouteContext = {
  request: NextRequest;
  /** Values of the pattern's `:name` segments. */
  params: Record<string, string>;
  /** The URL's query parameters. */
  query: URLSearchParams;
};
export type Route = {
  method: 'GET' | 'POST';
  /** Path below /api/, such as `projects/:id/library`. */
  pattern: string;
  handle: (context: RouteContext) => Response | Promise<Response>;
};

function matches(pattern: string[], path: string[]) {
  if (pattern.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(':')) params[pattern[i].slice(1)] = decodeURIComponent(path[i]);
    else if (pattern[i] !== path[i]) return null;
  }
  return params;
}

/**
 * Builds the API's request handler from a route table. Every request first passes the host and origin
 * check (loopback locally, the deployment's own hostname when hosted), then goes to the one route whose
 * method and pattern match exactly; anything else is a 404. Errors become JSON error responses.
 */
export function createRouter(routes: Route[]) {
  const compiled = routes.map(route => ({ ...route, segments: route.pattern.split('/') }));
  return async function handle(request: NextRequest): Promise<Response> {
    try {
      checkRequestOrigin(request.headers);
      const path = request.nextUrl.pathname.split('/').filter(Boolean).slice(1);
      for (const route of compiled) {
        if (route.method !== request.method) continue;
        const params = matches(route.segments, path);
        if (params) return await route.handle({ request, params, query: request.nextUrl.searchParams });
      }
      return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
