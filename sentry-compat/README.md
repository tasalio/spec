# Sentry SDK compatibility harness

One real thrown error per unmodified Sentry SDK, sent to a Tasalio project. Each must arrive as one issue with its
release, environment, user, breadcrumb and stack. Results are the Tested SDKs table on
https://tasalio.com/docs/migrate-sentry#tested. Replace `KEY` and `PROJECT` in every DSN with the parts of the
project's DSN, from the project's settings or `get_project_keys`.

| SDK | Version | Commands |
|---|---|---|
| @sentry/node | 11.24.0 | `npm i @sentry/node && node app.mjs` |
| @sentry/browser | 11.24.0 | `npm i @sentry/browser esbuild serve && npx esbuild app.js --bundle --outfile=bundle.js && npx serve -l 18777 .` then open http://localhost:18777/ in Chrome. A headless browser must send Chrome's user agent: its own is answered 200 and dropped as a bot |
| @sentry/nextjs | 11.24.0 | `npx create-next-app@latest app --ts --app --no-tailwind --no-eslint --no-src-dir --use-npm`, `npm i @sentry/nextjs`, copy the three files in, `npm run build && PORT=18780 npm start`, `curl -i localhost:18780/api/boom` (expects 500) |
| sentry-sdk | 3.0.2 | `python3 -m venv .venv && .venv/bin/pip install sentry-sdk && .venv/bin/python app.py` |
| sentry/sentry-laravel | 4.31.0 | `composer create-project laravel/laravel app --no-scripts && cd app && composer require sentry/sentry-laravel && cp .env.example .env && php artisan key:generate && php artisan vendor:publish --provider="Sentry\Laravel\ServiceProvider"`; add `Integration::handles($exceptions)` to `withExceptions` in bootstrap/app.php; append console.php to routes/console.php; `.env`: `SENTRY_LARAVEL_DSN`, `SENTRY_RELEASE=compat-laravel@1.0.0`, `SENTRY_ENVIRONMENT=compat-test`; `php artisan boom` |
| sentry/sentry-symfony | 5.17.0 | `composer create-project symfony/skeleton app && cd app && composer require sentry/sentry-symfony`; add `Sentry\SentryBundle\SentryBundle::class => ['all' => true]` to config/bundles.php (no flex recipe); copy sentry.yaml to config/packages/ and BoomCommand.php to src/Command/; `SENTRY_DSN` in .env.local; `php bin/console app:boom` |

Every app sets `release`, `environment`, a user id and one breadcrumb, so every column of the table is checked.
The versions are the ones last run, on 2026-12-09, each the newest release that day. Against a local server the DSN is
`http://KEY@localhost:28000/PROJECT`.
