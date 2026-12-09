import * as Sentry from '@sentry/nextjs';
Sentry.init({ dsn: 'https://KEY@in.tasalio.com/PROJECT', release: 'compat-nextjs@1.0.0', environment: 'compat-test', tracesSampleRate: 0 });
