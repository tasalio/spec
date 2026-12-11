# Changelog

## 1.6.0

### Behaviour

- Events carry the `trace_id` and `span_id` of the request, page or screen they were made in, at the top level (api.md §5.1), so Explore and `get_trace` link an event to its spans, logs and errors (section 8). Fixture: `scenarios.json`, capability `propagation`.
- Outgoing propagation (section 4.4): a `traceparent` the app set is kept; a `baggage` the app set keeps its members and gains `tasalio.*` once; no identity sends no `baggage`; a target matches its host and subdomains, never a host that only contains it; a backend joins repeated `baggage` and `cookie` headers. New capability `propagation`, whose scenarios pass headers to `hostFetch` as `args[1]`.
- A client's `traceparent` names the span id its own records carry, never a fresh random id.
- One trace per page or screen, renewed when the session rotates. The `$pageview` or screen event carries the view's `span_id` and is the trace's browser node. A note that OpenTelemetry forwards `baggage` on.
- Server-rendered pages: a backend SHOULD print `<meta name="traceparent">` and `<meta name="baggage">`, and a client MUST continue that trace on its first page view (section 4.4).
- OTLP: a `403` holds logs and spans for an hour, then tries again; it never stops other streams. A backend with a `tsl_pk_` key sends no OTLP (section 15.3).
- Remote config: each fetched config replaces the last, so a lifted restriction restores the code's own value, never above it (section 22).

### Redaction

- `url_userinfo` covers an empty user (`redis://:pw@host`) and an `@` inside the password, and stops at `?` and `#`.
- The `credential` check also passes a token with an uppercase letter after its first character beside a lowercase one, so letters-only `Basic` credentials are filtered and prose such as "Basic housekeeping" stays. `privacy.json` gains the cases.

## 1.5.1

### Behaviour

- Span attributes `url.full` and `http.url` are reduced as URLs and `url.path` and `http.target` as paths on every span an SDK sends, OpenTelemetry's included, after `beforeSendSpan` (section 19.5). `url.query` passes the value patterns.

## 1.5.0

### Behaviour

- Redaction is the SDK's job, on every surface: exception messages, source lines, breadcrumbs, properties, registered properties, traits, tags on the scope and per call, context, span names and attributes, log bodies and attributes, heartbeat output and replay. Every string passes the value patterns of `contracts/redact-patterns.json`; keys follow `contracts/redacted-keys.json`, split at acronyms too (`AWSSecretKey`). New options `redactValues`, `redactEnvValues` (backends, on by default, never `PWD` or `OLDPWD`) and `requestHeaders`; `redactedKeys` takes patterns, and framework filter lists add to it with their own meaning: Laravel's `$dontFlash` and Symfony's `password_parameter` as exact names, Rails' strings as substrings and Regexps as patterns, Django's `sensitive_post_parameters` as words. Redaction runs after the `before*` hooks and before strings are cut. A span's or log line's own `user.id`, `session.id` and `device.id` are kept.
- Normalising runs no app code: an unknown object, a framework proxy such as Flask's `request` included, is sent as its type name. Bodies, arguments and local variables are never sent; the host name only with `serverName`.
- Client page paths lose token-like segments (`/reset-password/*`); mobile screen names and deep links too.
- Transport: one deadline per request, name resolution and connecting included; one kept-alive connection, and one retry on a new connection when a reused one resets before the response; `408` is retried like `503`, and either one without `Retry-After` waits at least 10 s; an explicit `flush()` lifts local backoff, never a wait the server set; a `202` whose body never ends fails at the deadline; every SDK sends `sent_at`; any `Retry-After` or `X-RateLimit-Categories` wait is clamped to one hour (monthly caps stay at six); an HTML response is a network failure, and a client treats a `3xx` as one, while a backend stops on any `3xx` whatever its body; `maxBatchSize` halves after a timeout or a reset in every SDK; clocks for holds, rate valves and durations are monotonic; caller-supplied `eventId` and `timestamp`.
- Queues: `maxQueueBytes` (1 MiB client, 16 MiB backend); backend `maxQueueSize` is 10,000; logs and spans are queued apart and never evict events, identifies, errors or check-ins. Backends flush on `SIGTERM` and `SIGINT` (`handleSignals`) and exit as the signal would have.
- `optOut()` drops queued records that carry identity, counted with the new reason `consent`.
- Logs: `logLevel` (default `info`), `maxLogsPerSecond`, valid UTF-8 cut on code points, the `limits.json` `otlp` limits, maps and errors as messages, and in-process pino and winston rules.
- Heartbeats are addressed by handle: `POST /v1/check-ins` with the secret key, an optional `monitor` config that creates or updates the monitor, `startHeartbeat` for workers, ordered retry up to 3 attempts, no more pings after a `404`, exit codes outside 0 to 255 sent as `fail`, at most 100 pings waiting, and a `heartbeats` switch that is off in development. Exit code 0 is `ok` without `exitCode`. A `200` with `config_refused` is logged once and counts. A check-in moves its own environment's state. `monitor.schedule` is always a cron string, and an interval goes as `interval_seconds`. Scheduler hooks check in only the jobs the app names, or every job with `heartbeats: "all"`. PHP, with no timers, sends check-ins at flush; the CLI's `heartbeat` wrapper waits at most 2 s after the command and always exits with its code. 32-hex tokens keep working.
- Replay starts a new replay on a new session, holds offline segments up to 20 MiB, masks `contenteditable`, shadow roots and same-origin iframes, and strips the query from `href`, `src`, `srcset` and `action`. Dead clicks wait 2.5 s and skip modifier clicks, leaving links and form submits; vitals belong to the page that loaded.
- Context gains `$timezone`, and on mobile and desktop `$app_version` and `$app_build`, stored as ordinary context properties. Bots are filtered with `contracts/bot-user-agents.json`: clients send them no analytics, backends no request or trace.
- Mobile SDKs send `$app_install`, `$app_update` with `$previous_version` and `$previous_build`, and `$deep_link` with a reduced `$url` and its campaign parameters in the context. Capabilities `mobile` and `scheduler` are new.
- Release detection reads `KAMAL_VERSION` after `SOURCE_VERSION`, and skips empty values and unexpanded templates.
- `client_report.overhead` reports what the SDK cost its host, as api.md §5 defines it.
- Compiled code is sent as addresses: `instruction_addr` on a frame and `debug_meta.images` on its error (section 7.1), which the server resolves with the symbol file uploaded for the build id (api.md §10.2). `stacks.json` has a Dart case with its `image`, and `limits.json` `sourcemaps` the symbol file limits.
- New sections: 13.1 framework traps and 27 performance budgets: the browser `init` is 24 KiB gzipped in an app, 10 ms and `track` 0.2 ms median and 0.6 ms p95 at 4x throttling; PHP holds at most 8 KiB during `track` and 16 KiB during the middleware; a counter past its budget fails CI, and timings are gated only against the base branch. New capability `native-crashes`. The mock ingest has seven fault modes and takes handle check-ins.

### Settled

The nine places where this spec, api.md and the server disagreed:

- Browser authentication: browsers send simple requests with `?_k=` as api.md §1.2 says, reversing the browser half of 1.4.0, so no send waits on a preflight.
- Value scrubbing: the SDK redacts every surface; the server's scrubbing is a second line, and api.md §14 still holds for the analytics path.
- Request bodies: never sent, whatever `sendDefaultPii` says.
- Invalid replay selectors: an invalid mask or block selector turns replay off; an invalid unmask selector is skipped.
- Heartbeat retries: in order, up to 3 attempts, `404`, `429` and a `3xx` final.
- Failure output: the last 10,000 UTF-8 bytes, the tail the server keeps.
- `sent_at`: every SDK sends it, and ingest corrects only timestamps outside its window, so a resent record still de-duplicates.
- Recording URLs: attributes lose their query and fragment too, not only page URLs.
- Rate valves: `maxErrorsPerMinute` and `maxLogsPerSecond`.

## 1.4.0

- Breaking: every SDK sends its key as `Authorization: Bearer <key>` instead of `X-Tasalio-Key`. The mock ingest accepts nothing else.
- Browser requests carry the header too and pay one cached preflight; `?_k=` stays only for `sendBeacon` and the pixel, with the publishable key.

## 1.3.0

- A backend SDK sends only seven request headers by default (`accept`, `accept-language`, `content-length`, `content-type`, `host`, `referer`, `user-agent`). With `sendDefaultPii` it sends the rest, with any name holding a sensitive term filtered.
- A request's `url.path` is its route template when known, else its path with ids and tokens reduced to `*`. Span and breadcrumb URLs lose their userinfo and are reduced the same way. `fixtures/privacy.json` has the cases.

## 1.2.0

- Backend SDKs SHOULD offer `traceIds()`, `traceparent()` and `continueTrace(traceparent, fn)`, so a trace crosses a queue and log lines written to stdout link to it.
- `startSpan` takes `attributes`, which `tracesSampler` sees on a root span.
- A logger hook that carries spans (Rust's `tracing`) reads `otel.name`, `otel.kind` and `otel.status_code`, keeps spans below `INFO` when the app's filter does, and can turn its log records and breadcrumbs off.
- A heartbeat ping carries its token and no key.

## 1.1.0

- `tracesSampler`: an optional function that gives each root span its own trace rate from its name and attributes, such as a request's route.

## 1.0.0

First version, for the Tasalio SDKs, with:

- One spec for browser, mobile, server and edge SDKs, every rule tagged with its runtimes.
- Identity from the browser to the server in `traceparent` and `baggage`, with the `tsl_did` and `tsl_ses` cookies for full page loads.
- Known noise dropped in every SDK, not only the browser.
- A trace id for every request and job, even with tracing off.
- Logs and traces as OTLP from every backend SDK, with a small built-in tracer.
- Fixtures for consent, replay, OTLP, heartbeats and remote config.
- One key per runtime: the public key in clients, the secret key (which also sends logs and traces) in backends.
- Sensitive keys matched by whole words, so `author` and `inside` are kept.
- A mock ingest server.
- Heartbeat pings never make a job wait: SDKs with a background sender queue them in order and send each once.
