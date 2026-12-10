<!-- tasalio:header -->
<p align="center">
  <a href="https://tasalio.com" target="_blank">
    <picture>
      <source srcset="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/logo-white.svg" media="(prefers-color-scheme: dark)" />
      <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/logo.svg" alt="Tasalio" width="260" />
    </picture>
  </a>
</p>
<p align="center">Your whole product, run from your coding agent.</p>
<p align="center">
  <a href="https://github.com/tasalio/spec/actions/workflows/ci.yml"><img src="https://github.com/tasalio/spec/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/tasalio/spec/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-0E9F5B" alt="MIT licence" /></a>
</p>

# What's Tasalio?

Tasalio is error tracking, session replay, logs, traces, product and web analytics, and uptime checks in one place, built for your coding agent to read and act on. Claude Code, Cursor or Codex connects to the [Tasalio MCP server](https://tasalio.com/docs/mcp), reads the errors, sessions, logs, traces and events of the same users, and writes the fix. After the release, Tasalio checks whether the error came back. Hosted in Gravelines, France.

<p align="center">
  <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/errors.png" width="270" alt="An error with the line that broke" />
  <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/logs.png" width="270" alt="Logs" />
  <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/traces.png" width="270" alt="Traces" />
  <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/web-analytics.png" width="270" alt="Web analytics" />
  <img src="https://raw.githubusercontent.com/tasalio/spec/main/readme/assets/overview.png" width="270" alt="A project at a glance" />
</p>

## Official Tasalio SDKs

- [JavaScript](https://github.com/tasalio/js): browser, React, Vue, Angular, Node.js, Next.js, Nuxt, SvelteKit, Astro, TanStack Start, React Router, Bun, Deno, Cloudflare Workers
- [React Native and Expo](https://github.com/tasalio/js/tree/main/packages/react-native): iOS, Android and the web
- [PHP](https://github.com/tasalio/php): Laravel, Symfony, plain PHP
- [Python](https://github.com/tasalio/python): Django, FastAPI, Flask, Celery
- [Ruby](https://github.com/tasalio/ruby): Rails, Sidekiq, Sinatra
- [Go](https://github.com/tasalio/go): net/http, Chi, Gin, Echo, Fiber
- [Rust](https://github.com/tasalio/rust): Axum, Actix, tower, tracing
- [Flutter](https://github.com/tasalio/flutter): iOS, Android, web and desktop
- [CLI and bundler plugins](https://github.com/tasalio/cli): Vite, webpack, Rollup, esbuild, Rspack, Turbopack, Metro
- [Coding agents](https://github.com/tasalio/agent): Claude Code, Cursor, Codex

# The Tasalio SDK spec
<!-- /tasalio:header -->

How every Tasalio SDK behaves, the cases each one must pass, and a mock ingest server to test against. Every SDK, in every language, follows the same rules, so a person or an agent who knows one knows them all.

| | |
|---|---|
| [`SPEC.md`](SPEC.md) | The behaviour: options, identity, errors, events, logs, traces, heartbeats, replay, transport, privacy, and what "done" means |
| [`contracts/`](contracts) | Limits, reserved names, blocked ids and known noise, generated from the Tasalio server. Never edit by hand |
| [`fixtures/`](fixtures) | The cases every SDK runs in CI, tagged by capability |
| [`schema/`](schema) | The schema of the `tasalio-spec.json` each SDK commits |
| [`mock-ingest/`](mock-ingest) | A dependency-free ingest server that records requests and plays scripted responses |
| [`sentry-compat/`](sentry-compat) | Unmodified Sentry SDKs sending to Tasalio, to prove the compatible ingest routes |

The wire format is [`api.md`](https://tasalio.com/api.md).

## In an SDK repository

1. Commit a `tasalio-spec.json` at the root:

   ```json
   {
     "$schema": "https://raw.githubusercontent.com/tasalio/spec/main/schema/tasalio-spec.schema.json",
     "spec": "1.5.0",
     "lib": "tasalio-python",
     "runtimes": ["server"],
     "capabilities": ["common", "server", "otlp", "heartbeats", "config"],
     "skipped": {}
   }
   ```

2. Copy the contracts and fixtures in with `bin/sync ../python`. They land in `spec/` inside the SDK.
3. Run every case whose capability you listed, against your public API, asserting only what you send.
4. In CI, check out this repository and run `bin/sync --check .`, so a stale copy fails the build.

## Mock ingest

```bash
node mock-ingest/server.mjs 4318
```

Point an SDK's `host` at `http://localhost:4318`. Every ingest route answers as the real one does by default. For tests:

| Route | Does |
|---|---|
| `GET /__requests` | Everything received, bodies decompressed |
| `POST /__respond` | Queues responses: `[{"endpoint": "/v1/errors", "status": 429, "headers": {"retry-after": "30"}}]` |
| `POST /__config` | Sets the `/v1/config` body |
| `POST /__reset` | Forgets requests, responses and config |

A queued response may carry `fault` in place of `status`, to play a broken network. `ms` sets its timing.

| `fault` | Does |
|---|---|
| `hang` | Reads the request and never answers |
| `drip` | Writes the whole response one byte every `ms` (1000) |
| `headers-then-stall` | Sends the status and headers, then no body |
| `reset` | Resets the connection before any response byte |
| `garbage` | Answers with bytes that are not HTTP, then closes |
| `slow-accept` | Holds the next new connection unread for `ms` (5000), then answers as usual |
| `close-idle-sockets` | Answers, then closes the connection `ms` (100) later without warning, as a NAT or a frozen Lambda does |

`POST /v1/check-ins` takes a check-in by handle with the secret key (SPEC section 11) and answers `200 {"ok": true}`, `400 handle_required` or `invalid_status`; a public key, or the secret key in `?_k=`, gets `403 otlp_scope_required`. Script `404 monitor_not_found`, `400 invalid_monitor`, `429 check_in_rate_limited` or a `200` with `config_refused` through `/__respond`.

## Changing the spec

- `contracts/` and `fixtures/sampling.json` are generated from the Tasalio server; never edit them by hand.
- A change to what an SDK sends is a minor version at least. Bump `version` in `package.json` and note it in `CHANGELOG.md`.
- `npm test` checks every fixture parses, case names are unique, capabilities are known and links resolve, and runs the mock ingest's own test.

<!-- tasalio:footer -->
# Resources

- [Documentation](https://tasalio.com/docs)
- [Connect your coding agent](https://tasalio.com/docs/mcp)
- [The wire format](https://tasalio.com/api.md)
- [Changelog](https://github.com/tasalio/spec/blob/main/CHANGELOG.md)
- [Bug tracker](https://github.com/tasalio/spec/issues)
<!-- /tasalio:footer -->
