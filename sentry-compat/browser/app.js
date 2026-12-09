import * as Sentry from '@sentry/browser';
Sentry.init({ dsn: 'https://KEY@in.tasalio.com/PROJECT', release: 'compat-browser@1.0.0', environment: 'compat-test', tracesSampleRate: 0 });
Sentry.setUser({ id: 'user_browser_1' });
Sentry.addBreadcrumb({ category: 'test', message: 'before the throw (browser)', level: 'info' });
window.addEventListener('load', () => { setTimeout(() => { function boom() { throw new Error('sentry/browser compat: real throw'); } boom(); }, 100); });
document.body.textContent = 'sentry/browser loaded';
