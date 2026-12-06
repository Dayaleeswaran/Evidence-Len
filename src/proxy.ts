import { NextResponse, type NextRequest } from 'next/server';
import { accessDecision } from '@/lib/hosting';

/**
 * Access gate for hosted deployments. Locally (EVIDENCELENS_HOSTED unset) every request passes untouched;
 * the API route separately limits local use to loopback. When hosted, pages and API calls alike require
 * the access password, and a deployment without one refuses to serve at all.
 */
export function proxy(request: NextRequest) {
  const decision = accessDecision(request.headers.get('authorization'));
  if (decision === 'allow') return NextResponse.next();
  if (decision === 'misconfigured') {
    return new NextResponse('Hosted mode needs EVIDENCELENS_ACCESS_PASSWORD (at least 8 characters). Nothing is served until it is set.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new NextResponse('Access password required.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="EvidenceLens", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export const config = {
  // Static build assets and the icon (also the hosting health check) carry no data; everything else,
  // pages and API alike, goes through the gate.
  matcher: ['/((?!_next/static|_next/image|icon\\.svg$).*)'],
};
