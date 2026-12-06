import { createRouter } from '@/lib/api/router';
import { projectRoutes } from '@/lib/api/routes/projects';
import { runRoutes } from '@/lib/api/routes/runs';
import { agentRoutes } from '@/lib/api/routes/agent';
import { newsRoutes } from '@/lib/api/routes/news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Live analyses continue after the response (see projects/:id/runs) and can take several minutes.
export const maxDuration = 800;

/** Every /api/ endpoint. The route files list each one with its method and path. */
const handle = createRouter([...projectRoutes, ...runRoutes, ...agentRoutes, ...newsRoutes]);

export const GET = handle;
export const POST = handle;
