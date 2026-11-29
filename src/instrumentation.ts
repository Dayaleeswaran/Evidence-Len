/**
 * Next.js calls register() once per server instance. This is where the autonomous agent loop starts,
 * so watched folders are processed even when no browser tab is open.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.EVIDENCELENS_AGENT === 'off') return;
  const { startAgent } = await import('./lib/watcher');
  startAgent();
}
