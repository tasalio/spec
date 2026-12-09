import * as Sentry from '@sentry/nextjs';
export const dynamic = 'force-dynamic';
export async function GET() {
  Sentry.setUser({ id: 'user_nextjs_1' });
  Sentry.addBreadcrumb({ category: 'test', message: 'before the throw (nextjs)', level: 'info' });
  function boom() { throw new Error('sentry/nextjs compat: real throw'); }
  boom();
  return Response.json({ ok: true });
}
