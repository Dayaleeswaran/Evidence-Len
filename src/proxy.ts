import { NextResponse, type NextRequest } from 'next/server';
import { accessDecision, isHosted } from '@/lib/hosting';
import { LOCKED_CSP, newNonce, pageCsp } from '@/lib/csp';

/**
 * Runs before every page and API request.
 * 1. Optional access gate for hosted deployments. Locally (EVIDENCELENS_HOSTED unset) nothing is gated;
 *    the API route separately limits local use to loopback. When hosted with EVIDENCELENS_ACCESS_PASSWORD
 *    set, pages and API calls alike require that password.
 * 2. Content Security Policy: pages get a fresh script nonce per request, API responses a locked policy.
 * 3. HSTS on hosted (HTTPS) deployments.
 */
export function proxy(request: NextRequest) {
  const decision = accessDecision(request.headers.get('authorization'));
  if (decision === 'misconfigured') {
    return new NextResponse('EVIDENCELENS_ACCESS_PASSWORD must be at least 8 characters, or removed to leave the demo open. Nothing is served until then.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  if (decision === 'challenge') {
    return new NextResponse('Access password required.', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="EvidenceLens", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const hosted = isHosted();
  let response: NextResponse;
  if (request.nextUrl.pathname.startsWith('/api/')) {
    response = NextResponse.next();
    response.headers.set('Content-Security-Policy', LOCKED_CSP);
  } else {
    // Next.js reads the policy from the request headers and applies the nonce to its own scripts.
    const csp = pageCsp(newNonce(), { dev: process.env.NODE_ENV === 'development', https: hosted });
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('Content-Security-Policy', csp);
    response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('Content-Security-Policy', csp);
  }
  if (hosted) response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  return response;
}

export const config = {
  // Static build assets and the icon (also the hosting health check) carry no data and get their
  // headers from next.config.ts; everything else, pages and API alike, goes through the proxy.
  matcher: ['/((?!_next/static|_next/image|icon\\.svg$).*)'],
};
