import * as Sentry from '@sentry/nextjs';
import { connection } from 'next/server';
export async function GET() {
  await connection();
  Sentry.setUser({ id: 'user_nextjs_1' });
  Sentry.addBreadcrumb({ category: 'test', message: 'before the throw (nextjs)', level: 'info' });
  function boom() { throw new Error('sentry/nextjs compat: real throw'); }
  boom();
  return Response.json({ ok: true });
}
