import { connection } from 'next/server';
import Workspace from '@/components/workspace';

export default async function Home() {
  // Render per request so Next.js can stamp this request's CSP nonce on its scripts (see src/proxy.ts).
  await connection();
  return <Workspace />;
}
