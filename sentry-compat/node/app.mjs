import * as Sentry from '@sentry/node';
Sentry.init({ dsn: 'https://KEY@in.tasalio.com/PROJECT', release: 'compat-node@1.0.0', environment: 'compat-test', tracesSampleRate: 0 });
Sentry.setUser({ id: 'user_node_1' });
Sentry.addBreadcrumb({ category: 'test', message: 'before the throw (node)', level: 'info' });
function boom() { throw new Error('sentry/node compat: real throw'); }
try { boom(); } catch (e) { Sentry.captureException(e); }
await Sentry.flush(5000);
console.log('sent');
