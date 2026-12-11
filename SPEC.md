# How every Tasalio SDK behaves

Version 1.6.0. Every SDK in every language follows this document, so a person who knows one SDK knows them all, and an agent can set any of them up the same way.

The bytes on the wire are in [`api.md`](https://tasalio.com/api.md). This document is the behaviour: what an SDK does, when, and why. The numbers live in [`contracts/`](contracts), generated from the server's own constants. The cases live in [`fixtures/`](fixtures), and every SDK runs them in CI.

## 0. Reading this document

**Words.** MUST, MUST NOT, SHOULD and MAY mean what RFC 2119 says. A SHOULD that an SDK skips is listed in its `tasalio-spec.json` with a reason.

**Runtimes.** Every rule applies to all four runtimes unless it names some.

| Runtime | Means | Examples |
|---|---|---|
| `browser` | One person, a persisted device, a page that can close at any moment | `@tasalio/browser`, the script tag |
| `mobile` | One person, offline for long stretches, app updates over the air | `@tasalio/react-native` |
| `server` | Many people in one process, each request or job its own unit of work | Node, PHP, Python, Ruby, Go, Rust |
| `edge` | A server with no process lifetime: work ends when the response does | Cloudflare Workers, Vercel Edge, Deno Deploy, Supabase Edge Functions, AWS Lambda |

`browser` and `mobile` are the **client** runtimes. `server` and `edge` are the **backend** runtimes. Section 6 is where the two families differ on purpose: never copy a client rule into a backend SDK for symmetry, or the reverse.

**Fixed and flexible.** The table decides what an SDK may choose.

| Fixed in every SDK | Each SDK's own choice |
|---|---|
| The bytes on the wire and the endpoints | Casing: `captureException`, `capture_exception`, `CaptureException` |
| What each option means, its default and its `TASALIO_*` env name | Sync or async returns; errors as values where the language does that |
| Event names, reserved `$` keys, drop reasons | How scope is kept: AsyncLocalStorage, contextvars, Fiber storage, `context.Context` |
| The identity model | How integrations register: Laravel auto-discovery, Django settings, a Next.js config wrapper |
| The outcome of every shared fixture | Extra convenience methods built only on the required ones |
| Never break the host (section 21) | Skipped fixtures, each with a written reason |

An SDK MAY add API. It MUST NOT change the meaning of an API this document names.

**Versions.** This spec follows semver. A rule that changes what an SDK sends is a minor version at least. Each SDK declares the version it implements in `tasalio-spec.json` and in `context.$spec` on every event.

---

## 1. Configuration

- Every SDK MUST accept the options below, with the same meaning and default. Names follow the language: camelCase in JavaScript, snake_case in Python, Ruby and Rust, exported struct fields in Go, camelCase array keys in PHP and snake_case keys in Laravel's `config/tasalio.php` and Symfony's `tasalio.yaml`.
- Where the runtime has environment variables, each option with an env name MUST be readable from it. An option passed in code wins over the env var.
- A duration MUST carry its unit in its name (`flushIntervalMs`, `flush_interval_ms`). A rate is a number from 0 to 1.
- An unknown option MUST be logged once at warn level and ignored. A wrong type MUST be logged and replaced by the default. Neither may throw.

| Option | Env | Default | Notes |
|---|---|---|---|
| `key` | `TASALIO_KEY` | none | Client runtimes take the project's public key, `tsl_pk_…`. Backend runtimes take its secret key, `tsl_sk_…`, which also sends logs and traces. Without one the SDK is inert (section 2) |
| `host` | `TASALIO_HOST` | `https://in.tasalio.com` | Ingest address. Also the first-party proxy path, such as `/t` |
| `enabled` | `TASALIO_ENABLED` | `true` | `false` makes the SDK inert without a word |
| `debug` | `TASALIO_DEBUG` | `false` | Logs every drop, hold and response (section 20) |
| `release` | `TASALIO_RELEASE` | detected | From the platform's env when unset (section 23) |
| `environment` | `TASALIO_ENVIRONMENT` | `production`; `mobile` runtimes use `development` in debug builds (`__DEV__`, `kDebugMode`) | |
| `service` | `TASALIO_SERVICE` | the app's name | `service.name` on logs and spans. Backend only |
| `errors`, `events`, `logs`, `traces` | | `true` | Turn one product off. `replay` is an integration (section 12) |
| `errorSampleRate` | | `1` | Random per occurrence |
| `eventSampleRate` | | `1` | Deterministic per person (section 18) |
| `tracesSampleRate` | `TASALIO_TRACES_SAMPLE_RATE` | `1` | Respects a parent's decision |
| `tracesSampler` | | none | Optional. A rate per root span, in place of `tracesSampleRate` (section 18) |
| `flushAt` | | `20` client, `100` backend | Items that trigger a send |
| `flushIntervalMs` | | `5000` | |
| `maxQueueSize` | | `1000` client, `10000` backend | Records queued (section 16.1) |
| `maxQueueBytes` | | `1048576` client, `16777216` backend | Bytes queued (section 16.1) |
| `maxBatchSize` | | `100` browser, `50` mobile, `limits.json` `batch.maxItems` backend | Records in one request (section 15.2) |
| `requestTimeoutMs` | | `10000` | One deadline per request: name resolution, connecting, compression, upload and the whole response |
| `shutdownTimeoutMs` | | `2000` | The whole budget of `close()` |
| `handleSignals` | `TASALIO_HANDLE_SIGNALS` | `true` | Backend only. Flush on `SIGTERM` and `SIGINT` (section 16.3) |
| `sendDefaultPii` | | `false` | Section 19 |
| `redactedKeys` | | `[]` | Added to the built-in list, never replacing it. Words or patterns (section 19.2) |
| `redactValues` | | `[]` | Literal strings filtered wherever they appear (section 19.3) |
| `redactEnvValues` | | `true` | Backend only. Filters the values of secret environment variables (section 19.3) |
| `requestHeaders` | | `[]` | Backend only. Request headers sent besides the seven (section 19.4) |
| `sourceContextLines` | | `5` | Backend only. Lines around each in-app frame; `0` sends none (section 7.1) |
| `serverName` | | none | Backend only. Sent as the host name, which is never read from the machine |
| `logLevel` | `TASALIO_LOG_LEVEL` | `info` | The lowest level every logger hook sends; `off` sends none (section 9) |
| `maxLogsPerSecond` | `TASALIO_MAX_LOGS_PER_SECOND` | `1000` | `0` turns the valve off (section 9) |
| `maxErrorsPerMinute` | | `100` | Occurrences of one error shape a minute (section 7.4) |
| `heartbeats` | `TASALIO_HEARTBEATS` | `true`; `false` when `environment` is `development`, `dev`, `local`, `test` or `testing` | Backend only (section 11). `"all"` also checks in every scheduled job |
| `ignoreErrors` | | `[]` | Strings (substring) or patterns, matched against type and message |
| `beforeSend`, `beforeTrack`, `beforeBreadcrumb`, `beforeSendLog`, `beforeSendSpan` | | none | Section 14 |
| `integrations` | | `[]` | Section 13 |
| `defaultIntegrations` | | `true` | `false` drops every default, and in JavaScript its code too |
| `tracePropagationTargets` | | same origin | Hosts that receive `traceparent` and `baggage` (section 4.4) |
| `logger` | | the runtime's own | Where the SDK writes its own messages |
| `persistence` | | `localStorage+cookie` | Client only (section 17) |
| `consent` | | `granted` | Client only. `pending` waits for `optIn()` |
| `cookielessMode` | | `on_reject` | Client only. `always`, `on_reject` or `never` |
| `sessionTimeoutMs`, `sessionMaxMs` | | `1800000`, `86400000` | Client only |
| `pageUrl` | | none | Client only. Rewrites a page URL before the SDK reads it (section 19.5) |
| `filterBots`, `botUserAgents` | | `true`, `[]` | Client only. Section 8 |

---

## 2. Starting up

- `init(options)` MUST return a client and MUST NOT throw, whatever it is given.
- A second `init` in a runtime with one global client MUST log a warning and return the first client. Languages where clients are always explicit (Go, Rust) MAY build as many as the caller asks for.
- `init` MUST NOT wait on the network. Remote config (section 22) loads in the background.
- `edge` `init` MUST NOT do I/O or start a timer: Workers forbid both at global scope. Remote config is fetched inside the first request and registered with `waitUntil`.
- With `enabled: false`, the client MUST be inert in silence: no storage, no spool, no network, nothing logged above debug.
- With no key, or a key the SDK refuses (a secret `tsl_sk_` key in a client runtime), the client MUST log one error-level line naming the problem, then behave exactly as if disabled. A missing key is met first by a production boot, not by a developer, so it never takes the app down.
- A backend given a public `tsl_pk_` key MUST still send errors and events, and MUST log once at warn level that logs and traces need the secret key, then keep them off.
- Calls made before `init` MUST be no-ops that warn once. A browser snippet MAY queue them and replay them at `init`.
- Process-wide handlers (uncaught errors, signals, exit) MUST be installed once and shared by every client in the process. The app MUST be able to turn signal and exit handling off with `handleSignals: false` and call `close()` itself.

---

## 3. Public API

Every SDK MUST offer this surface. Casing follows the language; the meaning does not change.

| Call | Does | Returns |
|---|---|---|
| `captureException(error, context?)` | Sends an error | its `event_id`, or empty when dropped |
| `captureMessage(message, level?, context?)` | Sends a message as an error | its `event_id`, or empty |
| `track(name, properties?, options?)` | Sends an event | nothing |
| `identify(userId, set?, setOnce?)` | Links the device to a person and sets traits | nothing |
| `setTraits(set?, setOnce?)`, `unsetTraits(keys)` | Changes the current person's traits | nothing |
| `setUser(userId \| null)` | Sets the user on the current scope | nothing |
| `reset()` | Logout in a client; clears the scope in a backend | nothing |
| `setTag(key, value)`, `setTags(map)`, `setContext(name, map)` | Annotate errors on the current scope | nothing |
| `register(map)`, `unregister(key)` | Properties added to every event | nothing |
| `addBreadcrumb(crumb)` | Records a step for the next error | nothing |
| `withScope(fn)` | Runs `fn` in a forked scope | what `fn` returns |
| `checkIn(handle, status, options?)`, `withHeartbeat(handle, fn, options?)`, `startHeartbeat(handle, options?)` | Heartbeats (section 11) | `withHeartbeat` returns what `fn` returns; `startHeartbeat` returns a heartbeat |
| `startSpan(name, fn, options?)` | A span around `fn` (section 10) | what `fn` returns |
| `logger.<level>(message, attributes?)` | A log record (section 9) | nothing |
| `flush(timeoutMs?)` | Sends what is queued and waits | `true` when all of it was accepted |
| `close(timeoutMs?)` | Final flush, then stops for good | the same outcome on every call |

Client SDKs add `optIn()`, `optOut()`, `getDeviceId()`, `getSessionId()` and `getReplayId()`. Backend SDKs add the scope boundary of their runtime (`enterScope()` in Node, a middleware everywhere) and `scopeFromRequest(request)`. They SHOULD also offer, so a trace can cross a queue and reach log lines the SDK does not send:

| Call | Does | Returns |
|---|---|---|
| `traceIds()` | The current unit of work's trace id and active span id | both, or empty outside a unit of work |
| `traceparent()` | The active span as a `traceparent` header value, to hand to a job | the value, or empty outside a unit of work |
| `continueTrace(traceparent, fn)` | Runs `fn` as a new unit of work in that trace: its spans are children of that span and follow its sampled flag. An invalid value starts a new trace | what `fn` returns |

- Every argument MUST be accepted untyped at the boundary and checked inside. A wrong argument is a logged no-op (section 21).
- `track` options and `captureException` context take an `eventId` (a UUID) and a `timestamp` from the caller (section 15.4).
- `close` is terminal and `flush` is reusable. `shutdown` MAY be an alias of `close`. Neither may be renamed to mean the other.
- `withScope(fn)` MUST return `fn`'s value and MUST let `fn`'s exception through without capturing it.
- `group()` MUST NOT be offered: the server has no group model. The customer an event belongs to is the reserved `$account` property (section 8).

---

## 4. Identity

### 4.1 Two ids

**`device_id` is the device and `user_id` is the person.** There is no third id.

- `device_id` is minted by a client SDK, persisted, and **kept after login**: the device is still the device once someone signs in. A backend SDK never mints one device for the whole process. It adopts the id the caller propagates (section 4.4).
- `user_id` is whatever the app calls its user. It is sent on every event once known.
- An event or an `identify` carrying both records the link.

The server resolves identity when it reads, and never rewrites a stored row. An event sent while anonymous keeps its empty user forever, and resolves to the person as soon as their device is linked. So an SDK MUST NOT backfill, replay or resend anything on `identify`.

It follows that **an event with no `user_id` but a linked `device_id` resolves to that user**. Removing the user does not make events anonymous while the device stays. Section 6 turns this into rules.

### 4.2 First link wins

Once a device is linked to a user, a later `identify` with a different user is recorded but never wins: resolution takes the earliest link. The server only learns which link came first at read time, so the `202` does not report it. A client SDK MUST log a warning when it sees a second user on the same device. Last-wins would hand one person's whole pre-signup history to whoever logs in next on a shared browser.

### 4.3 Valid ids

- A user id is valid when, after trimming, it is a non-empty string of at most 255 bytes that is not in [`contracts/blocked-ids.json`](contracts/blocked-ids.json) (compared without case). These reach ingest when a client stringifies something that was not an id, and one would become a "user" every event is credited to.
- The same check applies at every entry: `identify`, `setUser`, propagated headers and cookies, and per-call options.
- An explicit id that fails MUST NOT be replaced by another person (the scope's user, say). An analytics call with one is refused with a warning and counted `invalid`. An error capture is still sent, with no identity at all.

### 4.4 From the browser to the server

The browser's identity follows its requests to the app's own server, so a server error, log or span belongs to the same visitor, session, replay and trace.

- A client SDK MUST add `traceparent` and `baggage` to `fetch` and `XMLHttpRequest` requests whose host matches `tracePropagationTargets` (default: the page's own origin), and to no other host. Identity on a third-party host such as a payment or AI provider leaks the visitor's id to that company.
- `baggage` MUST carry `tasalio.device_id` and `tasalio.session_id`, and MAY carry `tasalio.replay_id`. It MUST NOT carry the user id: the server resolves the person from the device.
- A backend SDK MUST read `traceparent` and `baggage` from every incoming request in every framework adapter, with or without OpenTelemetry. It continues the trace and adopts the device and session for that unit of work.
- A backend SDK MUST also send `traceparent`, and `baggage` with the same identity, on outgoing requests to its own `tracePropagationTargets` (default: none), so services in one app share a trace.
- A `traceparent` header the app set on a request itself is kept, and the SDK adds none. A `baggage` the app set keeps its members: the SDK adds its `tasalio.*` members to it, replacing only its own, so the request carries one `baggage` header. With no identity to carry, the SDK adds no `baggage`. The SDK never sends a header twice, whatever the case of its name.
- A string in `tracePropagationTargets` matches a request whose host is that host or a subdomain of it (`api.example.com` matches `eu.api.example.com`), never a host that only contains it (`api.example.com.evil.io`). A regular expression is tested against the whole URL.
- **One trace per page or screen.** A client starts a new trace on each page view or screen, and also at once when the session rotates (section 4.5) or on `reset()`, so a page left open never keeps one trace past its session.
- The parent id in the `traceparent` a client sends is the `span_id` its own records carry for that page or screen, never a fresh random id. The `$pageview` or screen event carries that `span_id` and the trace id: it is the browser's node in the trace, and a backend span whose parent is not a stored span leads back to it. A client stores no span of its own for the view.
- **Baggage travels on.** OpenTelemetry forwards an incoming `baggage` to every outbound call by default, third parties included. The ids are random and never carry the user id; an app that must keep them inside strips `baggage` at its edge.
- A backend joins repeated `baggage` and `cookie` headers before reading them; a proxy may split one into several.
- **Server-rendered pages.** A backend SDK that renders HTML SHOULD offer a helper that prints `<meta name="traceparent" content="00-<trace_id>-<span_id>-<flags>">` and `<meta name="baggage" content="tasalio.device_id=…,tasalio.session_id=…">` for the current unit of work, HTML-escaped, and nothing outside a unit of work. A client SDK MUST read both at start: its first page view continues that trace, and it adopts the device and session only when it has none stored. The server's render and the page then share one trace.
- **Full page loads carry no headers.** A client SDK with cookie persistence MUST write two first-party cookies, and a backend SDK MUST read them when `baggage` is absent:

| Cookie | Value |
|---|---|
| `tsl_did` | the device id |
| `tsl_ses` | `<session_id>.<start_ms>.<last_activity_ms>`; a backend reads the part before the first dot |

The names are fixed, so a server needs no configuration to find them. Two Tasalio projects on one site share the cookies, which is right: the device is the same device.

### 4.5 Sessions

`client` A session ends after `sessionTimeoutMs` (30 minutes) without activity or after `sessionMaxMs` (24 hours), whichever comes first. A new one starts at the next activity. The rotation MUST be shared across tabs, and a clock that jumps backwards MUST NOT keep a session alive. Activity is the person's input and records made in the foreground: DOM changes, media playback, timers and background work never extend a session or start one.

`mobile` A cold start of the app also starts a new session: a relaunch is a new visit. Coming back from the background keeps the session within `sessionTimeoutMs`.

`backend` A backend SDK has no sessions of its own. It sends the session it adopted, or none.

---

## 5. Traits

Three operations, as flat arguments, **never a builder**:

| | |
|---|---|
| `set` | last write wins |
| `setOnce` | first write wins: sign-up date, first referrer, original plan |
| `unset` | removes the key |

- `setOnce` guards against its own repetition, not against a later `set`. Calling `identify` on every page load with the same `setOnce` keeps the first value; an explicit `set` still overwrites it.
- Reserved keys start with `$` ([`contracts/reserved-traits.json`](contracts/reserved-traits.json)). The bare spellings (`email`, `name`) MUST be accepted and normalised. An unknown `$` key MUST be refused as `reserved_key`, so the namespace stays free for later additions.
- Values are flat scalars: string, number, boolean. `null` MUST be refused with a pointer to `unset`, because a stored null cannot be told from an absent key.
- `identify` and traits MUST work with `events: false`. An errors-only app still needs to know who hit the error.
- The SDK MUST send exactly what was passed, after redaction (section 19). It MUST NOT cache traits and send a merged set: that makes every report impossible to reproduce from the call site.

Fixtures: [`fixtures/traits.json`](fixtures/traits.json).

---

## 6. Scope and state

### 6.1 What lives where

| State | Client | Backend |
|---|---|---|
| user, device, session | the page or app, persisted | the active scope |
| tags, error context, request, breadcrumbs | the page or app | the active scope |
| registered properties (`register`) | the page or app, persisted | the active scope |
| configured defaults (`release`, `service`) | the client | the client |
| queues, holds, rate valves (sections 7.4 and 9), dedupe window, sender | the client | the client |

Tags and `setContext` annotate errors. `register` annotates events. Neither MUST leak into the other in either runtime: widening one into the other changes what a customer exports.

### 6.2 Backend scopes

- The active scope belongs to **one client and one unit of work** (a request, a job, a command, a task). The SDK MUST isolate it with the runtime's async context: AsyncLocalStorage in Node, contextvars in Python, Fiber storage in Ruby, `context.Context` in Go, task-locals in Rust, the request lifecycle in PHP. A runtime that cannot isolate overlapping work MUST say so in its README rather than claim it.
- Two clients in one process MUST NOT see each other's scope, even when one runs inside the other's callback.
- A **fresh** scope, at every request and job boundary, carries what was set for the whole process at startup (tags, context, registered properties set outside any unit of work), and never a user, device, session, request or breadcrumbs from whatever ran before.
- Every unit of work MUST get a trace id at its start, from an incoming `traceparent` or newly made, **even when tracing is off or sampled out**. Errors and logs carry it, so a log line always leads to its error.
- `setUser(null)` clears the explicit user only. The device stays, and section 4.1 means later events can still resolve to that user. It is not logout; use a fresh scope or `reset()`.
- `reset()` clears the whole active scope, registered properties included, and re-applies configured defaults. It never restores a user, device or session from configuration, never flushes, and never clears queues, holds or the closed state.
- A per-call identity (`track(name, props, { userId })`) applies to that call only. A missing one inherits the scope's; an invalid one is handled as in section 4.3.
- Trace and identity MUST follow work into a queue. A job dispatched inside a request carries the request's `traceparent` and identity in the job's own metadata (Laravel Context, a Symfony Messenger stamp, Celery headers, Sidekiq job hash, ActiveJob serialisation), and the job's scope starts from them.

### 6.3 Client identity

- `reset()` is logout. It MUST mint a **new `device_id`**, always, with no options. It clears user, session, registered properties, tags, context and breadcrumbs, keeps the consent decision, and MAY start a best-effort flush. Records already queued keep the identity they were captured with.
- `setUser(null)` is `reset()`.
- The README MUST show `reset()` on logout prominently. Without it the next person's first seconds belong to the previous one.
- A logout in one tab is a logout in every tab: the others adopt the new device instead of sending the old ids from memory.
- `withScope(fn)` follows the backend rule for return values and exceptions, but the browser has no async isolation: the scope is restored when `fn` returns, and covers tags and context only, never identity or consent.

Fixtures: [`fixtures/scenarios.json`](fixtures/scenarios.json), capabilities `server` and `browser`.

---

## 7. Errors

### 7.1 Shape

- `exceptions` is the cause chain, **thrown first**. `stack` inside one exception is **crash last**. These are opposite orders in one payload. Fixtures: [`fixtures/stacks.json`](fixtures/stacks.json).
- An exception group (Python's `ExceptionGroup`, JavaScript's `AggregateError`) is followed by the exceptions it holds, depth first, each with its own cause chain, within the same limit of exceptions per error.
- A frame is `{ file, line, col, function, in_app }`, plus `module` or `package` where the language has one, and `debug_id` (at most 64 bytes) when known. The server matches source maps by `debug_id` first, then by `release` and file path.
- `col` on the wire is **0-based**. Engines report 1-based columns, so structured frames MUST be shifted.
- `mobile` `server` **Compiled code with no file or line at run time** (Dart built with `--split-debug-info` or `--obfuscate`) is sent as addresses. A frame is `{ file: "", line: 0, function, in_app: true, instruction_addr, debug_id }`: `instruction_addr` is the address as hex text with `0x`, `function` the runtime's own `symbol+0xoffset` text when it prints one, and `debug_id` the build id of the image the frame is in. `in_app` is `true` because the SDK cannot tell; the server decides from the file once the frame resolves. The error carries `debug_meta.images`, one `{ type, debug_id, image_addr, arch }` for each build in the stack: `type` is `elf`, `debug_id` the build id in lowercase hex as the runtime prints it (at most 64 bytes), `image_addr` where the build was loaded, as hex text (Dart's `isolate_dso_base`), and `arch` the runtime's name for the architecture (`arm64`, `arm`, `x64`). The printed stack goes in `stack_raw` as well. The server resolves each frame with the symbol file uploaded for that build id (api.md §10.2): by the symbol and offset in `function` when the file defines the symbol, else by `instruction_addr` minus `image_addr`. Without a symbol file the frame stays as sent, so an SDK MUST NOT guess a file or a line. Fixture: the Dart case of [`fixtures/stacks.json`](fixtures/stacks.json), whose `image` is the entry of `debug_meta.images`.
- Backend SDKs SHOULD send `sourceContextLines` (5) lines of source before and after each in-app frame as `pre_context`, `context_line` and `post_context`. The reads are bounded: regular files only (a FIFO blocks), none over 2 MB, lines cut to 256 bytes, without blocking an event loop. The lines are redacted like any other string (section 19).
- An exception that was never thrown has no stack in Python, Ruby, Go and Rust. The SDK attaches the capture site's stack and sets `synthetic: true`.
- `in_app` is `false` for dependency code (`node_modules`, `vendor`, `site-packages`, gems, the Go module cache, `~/.cargo/registry`) and the runtime's own frames. `inAppInclude` and `inAppExclude`, where an SDK offers them, match whole path segments: `/work/app` does not match `/work/app-shared`.
- `browser` A frame is in-app only when its scheme is `http`, `https`, `file`, `blob`, `app`, `capacitor`, `ionic`, `webpack`, `webpack-internal` or `ng`, or it has none. A list of schemes to leave out misses the next one (`webkit-masked-url://`, `iabjs://`).
- `mechanism` is `{ type, handled, synthetic }`.
  - `type` is one of `limits.json` `errors.mechanisms`, or one of `uncaught` (a process-level handler outside JavaScript: Python's `sys.excepthook`, PHP's exception handler, Ruby's `at_exit`, Dart's `PlatformDispatcher.onError`, zones and isolates), `panic` (Go and Rust), `framework` (the framework's own error handler: Laravel, Symfony, Django, Rails, Express, Flutter's `FlutterError.onError`), `job` (a queue worker) and `logger` (`logger.exception` and its kin). The server stores an unknown type as `manual`.
  - `handled` defaults to `true` on the server, so a crash MUST send `false`. A caller's `handled: false` MUST be honoured on every capture method, messages included.
  - `synthetic` is `true` when the SDK made the exception up (a message, a non-Error rejection) and the stack is the SDK's.
- Grouping is the server's job and ignores line and column so it survives minification. An SDK MUST NOT send a per-occurrence `fingerprint`. A caller MAY pass one explicitly.

### 7.2 What an error carries

- `trace_id` and `span_id` of the active span or unit of work, and `replay_id` while a replay is recording.
- The scope's user, device, session, tags, context and breadcrumbs (at most `limits.json` `errors.maxBreadcrumbs`).
- The request (method, route template, path, headers) in backend SDKs, as section 19 limits them. Never the body, whatever `sendDefaultPii` says, and never a frame's arguments or local variables.
- An exception's own context where the language has one: Laravel's `context()` method, Python's `__notes__`, Ruby's `full_message`, Go's wrapped errors as the chain.
- `$route` (the route template, `/users/:id`) and `$account` when set (section 8).

### 7.3 Known noise

Every SDK MUST drop known noise before sending, so it costs no request and no rate-limit token. The server keeps its own filter on top for anything an older SDK sends.

- An error whose message contains a `denyMessageSubstrings` entry in [`contracts/inbound-filter.json`](contracts/inbound-filter.json).
- `client` An error whose every frame is on a `nonAppFrameSchemes` scheme (a browser extension, injected script), and one matching `browserNoisePatterns`.
- An error matching the caller's `ignoreErrors`, and, in framework adapters, what the framework itself is told not to report (Laravel's `dontReport`, Django's `Http404`, Rails' `rescue_responses`, Symfony's `HttpException` below 500).
- Each drop is counted `event_processor`.

Never emit one of those strings for an error you want kept. Other SDKs report a non-Error rejection as `Non-Error promise rejection captured`, which is on the list, so code ported from them deletes useful rejections such as `Promise.reject({ code: 'PAYMENT_FAILED' })`. Tasalio SDKs say `Rejected with a non-Error value`.

### 7.4 Duplicates and occurrences

Two things look alike and MUST NOT be conflated:

- **One failure seen twice**: a framework handler and a global handler both see the same thrown object. Report it once, keyed by the object itself.
- **The same error again**, in another request, job or person. That is an occurrence. Occurrence counts and affected-user counts are built from them, and the server cannot recover one that was never sent.

An SDK MAY suppress rapid repeats of one error shape, only in a **fixed** window (a repeat must not extend it, or a steady fault is hidden forever), only within one actor (a backend SDK keys the shape by the scope's user and device), and every suppressed repeat is counted `deduplicated`.

The **error valve** bounds a storm. `maxErrorsPerMinute` (100) caps the occurrences of one error shape sent in a minute, across actors; the SDK tracks at most 50 shapes, forgetting the least recently seen. `client` Automatic captures are also limited per error type: 10, then one every 10 seconds. Manual captures are never limited by type. Each drop is counted `ratelimit`.

---

## 8. Events

- Event names come from the caller and MUST NOT be rewritten, trimmed or re-cased.
- Names starting with `$` are reserved for the SDKs ([`contracts/reserved-events.json`](contracts/reserved-events.json) lists the page events the server filters by path). A caller's `$` event MUST be refused with a warning and counted `invalid`. The SDKs send these:

| Event | Sent by | Section |
|---|---|---|
| `$pageview`, `$engagement`, `$pageleave`, `$web_vital`, `$autocapture` | browser | api.md §5.6 |
| `$outbound_click`, `$download` | browser, when `/v1/config` asks | api.md §5.6 |
| `$rageclick`, `$deadclick` | browser | this section |
| `$screen` | mobile | this section |
| `$app_open`, `$app_background` | mobile | this section |
| `$app_install`, `$app_update`, `$deep_link` | mobile | this section |

- `$rageclick`: three clicks within one second within 30 pixels on one element. A click whose `detail` is 0 (a held Enter key, a scripted click) or a triple click that selects text is not a rage click, and controls made to be pressed repeatedly (steppers, pagers, number inputs) never are.
- `$deadclick`: a click on an interactive element with no DOM change, navigation or request within 2.5 seconds. A click is not dead when a modifier key is held, when it follows a link that leaves the document (another origin, a `target` other than the same frame, `download`, `mailto:` or `tel:`), when it submits a native form, or when `visibilitychange`, `blur` or `pagehide` follows within the window. The observer watches open shadow roots, and stops at the first mutation.
- `$app_install`: the first launch ever, sent once. A launch whose storage cannot be read sends none, since it cannot tell a new install from an old one. `$app_update`: the first launch on a version or build other than the last one stored, with `$previous_version` and `$previous_build`. `$deep_link`: the app was opened by a URL, sent with `$url` reduced like a page URL (section 19.5); its query is read only for the parameters in `contracts/campaign-params.json`, which go into the context, and the rest is dropped. Fixtures: [`fixtures/scenarios.json`](fixtures/scenarios.json), capability `mobile`.
- Click events carry the element's selector and text, masked by the same check replay uses (`tsl-mask`, `mask_all_text` and `mask_selectors` from `/v1/config`) and passed through the value patterns (section 19.3). Text that passes a Luhn check is blanked. An element with `tsl-no-capture` or `tsl-block`, or inside one, sends no `$autocapture`, `$rageclick` or `$deadclick`.
- `$web_vital` carries the URL and `$pageview_id` of the document's first page view: in a single-page app a late LCP or CLS belongs to the page that loaded, not the route on screen when it was sent. Vitals cover hard navigations only. A value of 900,000 ms or more, or a CLS above 100, is dropped and counted `invalid`. Attribution holds selectors, never DOM nodes.
- `client` A client cuts every context string it generates (the page URL, the referrer, the title, campaign values) to `batch.maxStringBytes` UTF-8 bytes, never inside a code point or a `%XX` escape: ingest refuses a whole event with a longer string. A route change sends the previous page's URL as `$referrer`, not `document.referrer` again.
- `client` Context carries `$timezone`, the IANA name (`Europe/Amsterdam`). `mobile` SDKs, and desktop ones, add `$app_version` and `$app_build`, the version and the build number apart. The server has no columns for these three, so they are not in `contracts/context-map.json`: they are stored as ordinary properties of the event's context. Mobile context (screen size, locale, time zone) is read again on return to the foreground and on change events, and never names the carrier or the Wi-Fi network.
- Reserved properties every SDK MAY set: `$route` (the route template; the server groups pages, vitals and errors by it), `$account` (the customer or organisation the person acted for), `$lib`, `$lib_version`, `$spec`. Context keys the server lifts into columns are in [`contracts/context-map.json`](contracts/context-map.json); send those spellings.
- `client` With `filterBots` (`true`), events from a bot are not sent: a user agent that contains, case-insensitively, an entry of `contracts/bot-user-agents.json` or of `botUserAgents`, or `navigator.webdriver` set. Each drop is counted `event_processor`, and the SDK says so once. Errors are still sent.
- An event MUST respect `limits.json` `batch`: at most `maxPropertiesPerEvent` properties after context is merged, strings at most `maxStringBytes`, nesting at most `maxNestingDepth`.
- Every event carries the `trace_id` and `span_id` of the unit of work, page or screen it was made in, at the top level (api.md §5.1), so an event leads to the spans, logs and errors around it. A backend stamps them even when tracing is off (section 6.2).
- Typed events: an SDK MAY generate typed `track` overloads from the project's tracking plan. The wire stays the same.

---

## 9. Logs

- Logs are sent to `/v1/logs` as OTLP/JSON log records, without needing the OpenTelemetry SDK.
- Each SDK MUST hook the language's standard logger with one line of setup: a Monolog handler and Laravel log channel (PHP), a `logging.Handler` (Python), a `Logger` and `BroadcastLogger` target (Ruby), an `slog.Handler` (Go), a `tracing` layer (Rust), and `pino` and `winston` transports plus the built-in `logger` (JavaScript).
- A record carries:
  - `body`, `severityText`, `severityNumber` (OTel's mapping: trace 1, debug 5, info 9, warn 13, error 17, fatal 21), `timeUnixNano`
  - `traceId` and `spanId` of the unit of work (section 6.2), so every log links to its request
  - resource `service.name`, `service.version` (the release), `deployment.environment.name`, `telemetry.sdk.name`, `telemetry.sdk.version`
  - attributes `user.id`, `session.id`, `device.id` when known, and the caller's own attributes
- A log at error level or above that carries an exception (`logger.exception` in Python, `Log::error($e)` in Laravel, `logger.error(err)` in pino) MUST also be captured as an error with mechanism `logger`, once.
- Log records MUST be redacted by section 19 after `beforeSendLog`, before queueing (section 14). `beforeSendLog` MAY drop or change them.
- `logLevel` (`TASALIO_LOG_LEVEL`, default `info`) is the lowest level every hook sends, and `off` sends none. A hook MUST NOT hold its own higher floor.
- `severityText` is the source's own level name, lowercased (`notice`, `critical`, a custom pino level). `severityNumber` follows OTel, sub-levels included: notice 10, critical 18, alert 19, emergency 21.
- `maxLogsPerSecond` (`TASALIO_MAX_LOGS_PER_SECOND`, 1,000; `0` turns it off) admits a burst of ten times the rate, then drops the newest lines **before they are normalised**, so a storm costs no serialising. Each drop is counted `ratelimit` with category `log`, and the SDK warns once a minute at most.
- A map passed as the message becomes the record's attributes, redacted, with the body its JSON cut to the body limit. An error passed as the message gives the body `Type: message` and the attributes `exception.type`, `exception.message` and `exception.stacktrace`. Never `[object Object]`, and never a language's `repr` of the map.
- Every string is valid UTF-8, cut by UTF-8 bytes on a code point. A lone surrogate or an invalid byte becomes U+FFFD. Ingest refuses a body that is not valid JSON, so one bad string would cost the whole batch.
- The limits are `limits.json` `otlp`, not the event limits: attribute values up to 2 KiB, 16 KiB for a stack trace or a query, at most 128 attributes, a body up to 32 KiB (api.md §20).
- `code.file.path`, `code.line.number` and `code.function.name` are sent only where the logger gives them without a stack walk. The logger's name is the OTLP scope. The resource carries `process.pid`, and `host.name` only when `serverName` is set.
- A hook's own flush, reset or close, which frameworks call on their own schedule (Rails' `flush_all!`, Python's `dictConfig`), MUST NOT wait on the network. Only the client's `flush` and `close` do.
- The SDK's own log lines, and lines written while it sends (an HTTP client logging the SDK's request), MUST NOT become records. Fixture: the hook on the root logger at `debug`, beside an HTTP client that logs every request, sends one `/v1/logs` request.
- `pino` runs in-process, never as a worker-thread transport: a worker loses the async context and cannot be flushed in serverless. The `winston` transport resolves its `_final` only after its records are flushed.
- `server` Where the hook also carries spans (Rust's `tracing`), the app MUST be able to turn its log records and its breadcrumbs off, each on its own, for logs that leave another way (stdout and a log shipper). Spans and errors still go.
- `console` capture is opt-in in JavaScript (`captureConsole: ['error']`). Apps built by agents log with `console.log`, so the install guide offers it.

---

## 10. Traces

### 10.1 Our own small tracer

Every backend SDK MUST trace without the OpenTelemetry SDK installed, sending OTLP/JSON spans to `/v1/traces`.

- One span per incoming request: kind `SERVER`, name `<method> <route template>`, attributes `http.request.method`, `http.route`, `url.path` (section 19), `http.response.status_code`, `server.address`.
- One span per outgoing HTTP request through the runtime's standard client (and the common libraries named in each SDK's step): kind `CLIENT`, name `<method>`, attributes `http.request.method`, `url.full` (section 19), `server.address`, `http.response.status_code`.
- One span per job or task: kind `CONSUMER`, name the job's class or task name, attributes `messaging.system` (`laravel`, `symfony_messenger`, `celery`, `sidekiq`, `active_job`, `bullmq`), `messaging.destination.name` (the queue).
- Database spans where the framework publishes query events without extra packages: Laravel, Doctrine, ActiveRecord (ActiveSupport notifications), Django: kind `CLIENT`, `db.system.name`, `db.query.text` with literals masked, `db.operation.name`. Every literal form is masked: `'…'`, `"…"` where the database reads it as a string (MySQL), `X'…'`, `0x…`, `E'…'`, `$tag$…$tag$` and numbers. The statement is cut to 16 KiB before masking.
- `server` `edge` A request whose `User-Agent` contains, case-insensitively, an entry of `contracts/bot-user-agents.json` (crawlers, headless browsers, Tasalio's own `Tasalio-Uptime`) makes no span and no request events; its errors are still captured. An uptime check every minute would otherwise be 1,440 traces a day.
- `startSpan(name, fn, { attributes })` for the caller's own spans. `tracesSampler` sees the attributes of a root span.
- `server` A logger hook that also carries spans (Rust's `tracing`) keeps spans of every level the app's own filter lets through, and reads `otel.name`, `otel.kind` and `otel.status_code` as `tracing-opentelemetry` does: they set the span's name, kind and status, and are not attributes. An `ERROR` event marks its span as an error unless the status was set to `OK`.
- Span durations come from a monotonic clock. An unsampled span does no work beyond its ids.
- At most 1,000 spans per trace in one process; the rest are dropped and counted. A trace's spans are sent when its root ends, and a long job or CLI command flushes finished spans every `flushIntervalMs`.
- Span status is `ERROR` for 5xx responses and thrown exceptions; 4xx on a `SERVER` span is not an error.

### 10.2 Sampling

- `tracesSampleRate`, or the rate `tracesSampler` returns, decides at the root, by `trace_id` (section 18). A unit of work with an incoming `traceparent` MUST follow its sampled flag.
- A sampled-out trace still has its trace id (section 6.2): errors and logs link to it, the spans are not sent.
- A root sampled at a rate below 1 SHOULD write the rate into `tracestate` as OpenTelemetry's threshold, `ot=th:<hex>`, so the server can weight the traffic it did not see.
- `client` A client SDK makes no spans of its own in 1.0. It decides the sampled flag for the `traceparent` it propagates with the same rate and keeps it for the page view.

### 10.3 OpenTelemetry

- An app that already runs OpenTelemetry MUST keep working as-is: the SDK detects a registered tracer provider and adds Tasalio's span processor (identity attributes) and exporter to it instead of starting its own tracer.
- Database and library instrumentation beyond section 10.1 comes from the official OTel instrumentations, offered as an optional one-call setup in Node (`@tasalio/node/otel`) and Python (`tasalio[otel]`). Next.js builds on `@vercel/otel`.
- Spans from either path carry `user.id`, `session.id`, `device.id`, `service.*` and `deployment.environment.name`.
- The exporter applies section 19 to every span it sends, those of other instrumentations included: `url.full`, `http.url`, `url.path`, `http.target`, `url.query`, `db.query.text`, `db.statement` and `http.*.header.*`.

---

## 11. Heartbeats

A heartbeat is a monitor that expects a job to report on its schedule. An SDK checks in by the monitor's **handle**, the name it has in Tasalio (`nightly-sync`), and can create or update the monitor from code.

| Call | Does |
|---|---|
| `checkIn(handle, status, options?)` | One check-in. `status` is `start`, `ok`, `fail` or an exit code. Options: `runId`, `durationMs`, `output`, `monitor` |
| `withHeartbeat(handle, fn, options?)` | Sends `start`, runs `fn`, then sends `ok`, or `fail` when `fn` throws. Option: `monitor` |
| `startHeartbeat(handle, options?)` | For a worker that runs for good: `ok` now and every `intervalMs` (60,000, at least 30,000). Returns a heartbeat with `tick()` and `stop()` |

- A check-in is `POST /v1/check-ins` with `Authorization: Bearer tsl_sk_…` and a JSON body: `handle`, `status` (`start`, `ok` or `fail`), `runId`, and when known `durationMs`, `exitCode`, `output`, `environment`, `release`, `traceId`, `spanId`, `eventId` and `monitor` (api.md §18.2). A start and its finish share `runId`, a UUID or up to 36 letters, digits and `-`.
- A check-in moves the state of the heartbeat in its own `environment`: a staging run never closes or fails a production run of the same handle.
- `monitor` creates the heartbeat when the handle is new, or updates it: `name`, `schedule` or `interval_seconds`, `timezone` (an IANA name) and `grace` (minutes). `schedule` is always a cron expression, as a string. A schedule that is an interval (Celery beat's number of seconds or `timedelta`, APScheduler's `IntervalTrigger`, a `@every` spec) is sent as `interval_seconds`, a whole number, and without `schedule`: never a number in `schedule`. It is sent when the caller passes it; scheduler hooks pass it on `start`.
- A value of exactly 32 lowercase hex characters is a token, as in 1.4: it is pinged on `/v1/check-ins/<token>` as api.md §18.2 describes. The token is the ping's only credential, so a token ping MUST NOT carry `Authorization` or `?_k=`. Anything else is a handle.
- A check-in by handle needs the secret key. With a public key it is a logged no-op, so a client can never create monitors; ingest would answer `403 otlp_scope_required`. A client SDK MUST NOT offer heartbeats.
- **Answers.** `200 {"ok": true}` is taken. A `200` that carries `config_refused` was taken too, but its `monitor` could not be applied: log the reason once at warn and go on. `400` (`handle_required`, `invalid_handle`, `invalid_status`, `invalid_monitor`) and `403` are final and logged. `404 monitor_not_found` is a handle with no heartbeat and no `monitor`. `429 check_in_rate_limited` (past 60 check-ins a minute for one heartbeat) is final for that ping.
- **Exit codes.** `0` is `ok`, sent without `exitCode`. `1` to `255` is `fail` with `exitCode`. Anything else (a negative or larger number, a non-integer, a process killed by a signal) is `fail` without `exitCode`. Never clamp or wrap one: `-1` must not become success, nor `256` become `0`. An exit the language makes inside the job (`exit`, `os.Exit`, `exit!`) sends its code, and a run still open when the process exits sends `fail`.
- **Output.** On a failure `output` is the error's `Type: message`, redacted (section 19), never the stack. Any output is cut to its last 10,000 UTF-8 bytes, on a code point, so the line that failed survives; the server keeps the same tail.
- `durationMs` comes from a monotonic clock.
- `withHeartbeat` runs `fn` as a unit of work (section 6.2). It captures what `fn` throws once, tagged `heartbeat.handle` and `heartbeat.run_id`, never with a token, then throws it on. It returns what `fn` returns.
- **Pings never make the job wait.** A ping MUST NOT throw into the job and MUST NOT make it wait on the network. An SDK with a background sender queues pings in the order they were made. A ping that meets a network error, a timeout, `408` or a `5xx` is tried again, 3 attempts in all, 1 s then 2 s apart, before the next ping goes, so a `start` never lands after its finish. `404`, `429` and a `3xx`, whatever its body, are final (section 15 rule 4). `flush` and `close` cover queued pings. An SDK with no background sender sends in-line, never longer than `requestTimeoutMs` in all. A failed ping is logged.
- **At most 100 pings wait.** Past that the newest is dropped and logged: dropping the oldest could lose a `start` whose finish is still sent.
- After a `404`, the SDK stops checking in that handle or token for the life of the process, with one error log: a deleted heartbeat will not come back by itself, and every further ping is wasted work. Ingest limits unknown tokens per address in a bucket of their own, so they never cost the app its other requests.
- `heartbeats` (`true`, `false` or `"all"`; `false` when `environment` is `development`, `dev`, `local`, `test` or `testing`) turns check-ins off, so a laptop never pages anyone. `heartbeats: true` overrides it. A test helper never pings.
- **`startHeartbeat`** pings at once, then on a timer that never keeps the process alive. Once `tick()` has been called, a timer ping goes only when there was a tick since the one before, so a stuck loop goes silent. `stop()` and `close` send nothing more. A forked child does not inherit it. A second call with the same handle returns the same heartbeat. Several replicas on one handle prove only that one of them is alive.
- `server` **Runtimes without timers** (PHP): check-ins are queued and sent at the next flush, at the end of the request or job at the latest. A scheduler hook sends `start` at once, so a run that never finishes is still seen to begin. `startHeartbeat` pings when the client is next used, and never more often than `intervalMs`.
- **The CLI** wraps a command (`tasalio heartbeat <handle> -- <command>`): it sends `start`, runs the command, then sends its outcome with the exit code as above. All its waiting after the command ends, retries included, shares one budget of 2 s, and the CLI always exits with the command's own exit code, whatever the pings met.
- **Scheduler hooks** check in only the jobs the app names with a handle, the framework's own way (an option on the task, a macro, an argument to the hook): a heartbeat is a monitor on the customer's plan, so a hook never creates one unasked. `heartbeats: "all"` (`TASALIO_HEARTBEATS=all`), the one setting for it, checks in every scheduled job as well, by its name made a handle as below. In development `"all"` sends nothing: only an explicit `true` overrides that default. A hook SHOULD read the framework's own schedule and send it as `monitor` on `start`: Laravel's scheduler, Symfony Scheduler, Celery beat, RQ, APScheduler, sidekiq-cron, Solid Queue recurring tasks, GoodJob, node-cron, `cron`, node-schedule, Vercel cron, `Deno.cron`, Go's `robfig/cron` and `tokio-cron-scheduler`. The handle is the job's name, lowercased, with each run of characters other than `a-z`, `0-9`, `_` and `-` made one `-`, at most 64 characters. A job that runs more often than once a minute is skipped with a warning: a minute is the server's floor.

Fixtures: [`fixtures/heartbeats.json`](fixtures/heartbeats.json), capabilities `heartbeats` and `scheduler`.

---

## 12. Replay

`browser` Replay follows api.md §19.2. The rules a client MUST keep:

**Starting and stopping**

- The replay code loads lazily, only when the integration is installed and a session will be recorded.
- Two ways to start: record a sample of sessions from the first page view, or keep the last 60 seconds in memory and send it when an error is captured or a trigger event is tracked. The buffer SHOULD keep the window before the current one, so an error sends 60 to 120 seconds, never less than a minute.
- Nothing is sent for a recording under 5 seconds, for a cookieless session, without consent, or after opt-out. No segment 0 is sent before the first interaction in a visible document, and nothing is recorded while the page is prerendering: a background tab that is never seen costs nothing.
- Recording starts at `DOMContentLoaded`, never waiting for `load`, which may never fire.
- **A new session is a new replay.** On a session rotation or `reset()`, the recording sends its tail under the old ids, then starts a new `replay_id` with a full snapshot when the new session is sampled or buffered.
- Only the person's input counts as activity for the idle pause; DOM changes and media playback do not.
- `403`, `409` and `429` from `/v1/replay` stop recording for the session.
- A second session recorder on the page makes the integration warn and do nothing.
- An error the recorder catches from a patched browser API that came from the app is thrown on, never swallowed.

**Masking**

- **Masking happens in the browser.** Every input is masked, `contenteditable` included, and a password input can never be unmasked; its length shows as a fixed 8 characters. The classes `tsl-mask` (mask text), `tsl-block` (record an empty box) and `tsl-unmask` work alongside the selectors from `/v1/config`, and reach into open shadow roots and same-origin iframes.
- An invalid mask or block selector turns replay off for the page, with a warning: a mask that did not apply would leak what it was meant to hide. An invalid unmask selector is skipped and the rest apply.
- URLs in a recording lose their query and fragment: page URLs, and the `href`, `src`, `srcset` and `action` attributes.
- Recorded text, attribute values and console lines pass the value patterns (section 19.3). Console lines stop at 1,000 per page view. Request rows hold method, reduced URL, status and duration, never bodies or headers.
- No pointer movement or click inside a `tsl-block` element is recorded. Canvas is not recorded, and cross-origin iframes and canvases are empty boxes.

**Size and delivery**

- A segment every 5 seconds or at 1 MiB, a full snapshot every 5 minutes, a pause after 5 minutes without input. No full snapshot while the tab is hidden or idle; one on return.
- A batch of more than 10,000 mutations is dropped and replaced by a full snapshot, at most once a minute. Recording stops after 3 such batches in 5 minutes.
- A full snapshot over the segment limit is taken once more without inlined stylesheets and without `data:` URLs over 256 KiB. After a `413` the next segment is a full snapshot.
- Offline, segments are held until the browser is back online, up to 20 MiB unsent; past that, recording stops.
- On page hide, what could not be sent (under the minimum duration, still compressing, or past the keepalive budget of section 15.2) is parked in `tsl_replay_buffer`, at most 512 KiB, and the next page of the session sends it. So the minute before an error is not lost to a navigation.
- Drops are counted (section 20) with category `replay`: `event_processor`, `invalid` for a `413`, `send_error` and `ratelimit`.

Fixtures: [`fixtures/replay.json`](fixtures/replay.json) and [`fixtures/replay-privacy.json`](fixtures/replay-privacy.json).

---

## 13. Integrations

- An integration is a value with a `name` and a `setup(host)` that MAY return a teardown. The host gives it capture, track, breadcrumbs, the logger, the current scope, and the events `error`, `event`, `breadcrumb`, `consent` and `flush`.
- Each SDK MUST list its default integrations per runtime in its README. Each MUST be switchable off on its own, and `defaultIntegrations: false` turns them all off.
- Adding an integration twice by name MUST be a no-op with a debug log.
- Setup MUST survive partial failure: a global that cannot be patched is skipped with a log, and what was patched before it keeps working.
- Framework adapters (middleware, service providers, bundles, Railties) MUST work with one import and one line of config, and with the framework's own conventions: Laravel auto-discovery and `config/tasalio.php`, a Symfony bundle and Flex recipe, Django `INSTALLED_APPS` or `MIDDLEWARE`, a Rails initializer generator, a Next.js config wrapper and `instrumentation.ts`.

### 13.1 Framework traps

Every adapter MUST hold to these. Each is a bug another SDK shipped.

- **Never force lazy state to load.** Reading Django's `request.user` in an async view raises `SynchronousOnlyOperation`. An adapter reads the user only once the framework has loaded it.
- **Report the final response status**, not the first one set.
- **Capture a thrown object once** across the middleware and the framework's own error reporter (section 7.4).
- **Never read, clone or tee a request body.** A clone in Next.js middleware has corrupted the body the route received.
- **Wrap once.** An adapter that wraps the handler again on every request overflows the stack after about a thousand requests: 2,000 requests run at a constant stack depth.
- **Long-lived PHP workers** (Octane, FrankenPHP, RoadRunner) get a fresh scope per request, flush per request or tick, and keep memory flat over 10,000 requests, checked by the example app.
- **Queue workers flush after each job** (section 16.3).

---

## 14. Hooks and processing order

Every record goes through the same steps, in this order. Each drop is counted with the reason in brackets.

1. Normalise: a bounded copy that runs no app code (section 19.7) `[invalid]`
2. Merge the scope
3. Integration processors `[event_processor]`
4. Known noise and `ignoreErrors` (section 7.3) `[event_processor]`
5. The `before*` hook `[before_send]`
6. Redact (section 19): keys, values, URLs and headers over the whole record, then cut to the limits
7. Sample `[sample_rate]`
8. Queue `[queue_overflow]`

- **Redaction runs after the hook.** A hook sees the record as the app made it, and nothing it returns can bring back a value section 19 removes.
- A hook runs once, at capture. Its result MUST be normalised and serialised again before queueing, so a hook that returns a cycle, a BigInt or a live object costs only that record.
- Returning `null` (or the language's nothing) drops the record. Returning something that is not a record is treated as `null` with a warning.
- A hook that throws drops only that record, is logged, and MUST NOT recurse into the SDK.

---

## 15. Transport

[`fixtures/responses.json`](fixtures/responses.json) is the whole state machine. The rules that lose data quietly when wrong:

1. **Any `2xx` is an acceptance.** Ingest answers `202`, which means durably queued. A proxy may answer `200` or `204`; resending those duplicates data.
2. **`503` and `408` mean the batch was NOT stored.** Keep it and retry, with `Retry-After` as the floor of an exponential schedule with jitter. A `408` or a `503` without `Retry-After` takes 10 s as its floor, the wait ingest's own `503` asks for: a proxy gave up on the upload, and a retry a second later over the same link fails the same way.
3. **`429` is never retried inline.** Hold the categories and let the queue drain later.
4. **Never follow a redirect.** `fetch` follows by default and would resend the body and key to wherever `Location` points. `backend` A `3xx` is a misconfiguration, whatever its body: stop sending, say so once, and keep what is queued. `client` A `3xx` comes far more often from a captive portal, so it is a network failure (rule 7). This is the one row where the families differ: the `client` field of a responses.json row binds client runtimes only, and every backend follows its `action`.
5. **`401` and `403` stop sending.** That queue can never be delivered, so it is dropped and counted.
6. **A permanent refusal is not a success.** A `400`, or a record rejected inside a `202`, is dropped (resending fails the same way), counted `invalid`, and makes that flush report failure.
7. **HTML is never ingest's answer.** A response whose `Content-Type` is `text/html`, whatever its status, comes from a captive portal or a proxy, and is a network failure: keep the queue, use none of the retry budget, and try again after the next network change, return to the foreground or page load, or after five minutes, whichever comes first. Hotel Wi-Fi answers `200` with a login page, and counting it as an acceptance deletes the batch. A `401` or `403` stops sending only when it carries ingest's JSON envelope, and a `3xx` in a backend stops sending whatever its body (rule 4).

### 15.1 Holds

- A hold starts from the categories the endpoint governs (`/v1/batch`: `event`, `identify`; `/v1/errors`: `error`). `X-RateLimit-Categories: <seconds>:<cat>;<cat>` MAY narrow that set and MUST NOT widen it. A throttled event batch never stalls an error report, so the next send is scheduled for the earliest category that is free.
- The wait is the header's seconds when positive, else `Retry-After` (seconds or an HTTP date), else the local schedule.
- A monthly cap (`monthly_cap_exceeded`, `monthly_error_cap_exceeded`) holds for the server's `Retry-After`, **never longer than six hours at a time**, and six hours when there is none. A customer who raises their cap mid-month starts sending again the same afternoon. Tell the developer once.
- Any other wait read from `Retry-After` or `X-RateLimit-Categories` is clamped to **one hour**, on a `429` and a `503` alike. A proxy answering `Retry-After: 31536000` must not park the queue for a year.
- Holds, backoff and rate valves run on a monotonic clock. A wall clock moved back an hour must not stop sending for an hour.

### 15.2 Requests

- `server` `mobile` `edge` Every request to ingest MUST carry the key as `Authorization: Bearer <key>`, the standard header proxies, logs and secret scanners already treat as a credential.
- `browser` Browser requests are simple requests (api.md §1.2): `Content-Type: text/plain`, the publishable `tsl_pk_` key as `?_k=`, `?compression=gzip` for a gzipped body, and no other header, so the browser sends no `OPTIONS` preflight. A preflight costs a round trip each time its cache runs out, ten minutes in some engines, and it is the request a closing page loses. Requests to ingest are made with `referrerPolicy: 'strict-origin'`, so the page's path and query never reach ingest or a proxy's logs.
- `server` `mobile` `edge` SDKs SHOULD send `User-Agent: <$lib>/<$lib_version>`, e.g. `tasalio-python/1.2.0`, and `Content-Encoding: gzip` for a gzipped body. The SDK's name also rides in `context.$lib`.
- Bodies over 1 KiB SHOULD be gzipped where the runtime can (`CompressionStream` in browsers), at level 6 or below. When compression fails or overruns its share of the deadline, the body is sent plain, once. Node compresses with `zlib`, never through a `Blob` or a web stream body.
- Batches are split by count (`limits.json` `batch.maxItems`, `errors.maxItems`) and by bytes (`request.maxBodyBytes`). A `413` is halved down to a single record; a record that still does not fit is dropped as `invalid`.
- `maxBatchSize` caps the records in one request: 100 in browsers, 50 on mobile, `batch.maxItems` in backends. In every SDK, after a timeout or a connection reset the next batch is half the size, down to 1, and it returns to `maxBatchSize` after an accepted request. Otherwise a large batch on a slow link times out the same way until it ages out.
- **One deadline per request.** `requestTimeoutMs` covers name resolution, connecting, TLS, compression, the upload and reading the whole response. A timeout per socket read is not a deadline: a server sending one byte a second holds it forever. A body that never finishes is a timeout, and a timeout is a failure: a `202` status line followed by a body that never ends fails at `requestTimeoutMs` and is retried, never counted accepted.
- **One connection.** A client keeps one kept-alive connection to ingest, with at most one ingest request in flight, plus one heartbeat ping and one config fetch. When a reused connection resets or ends before any response byte, the request is sent again at once on a new connection, once, inside the same deadline and outside the retry budget: NAT timeouts and frozen serverless functions close idle sockets without a word. The mock ingest's fault modes play each case.
- `client` On page hide the SDK sends what it can with `fetch` and `keepalive`, or `sendBeacon` with the key as `?_k=`, within 48 KiB in all, errors first: the browser's keepalive quota is 64 KiB, shared with the page. What does not fit stays persisted for the next page. A hide flush never waits behind a request in flight, and never trusts `visibilityState`: `pagehide` can fire while the page still says it is visible.
- Attempts made while the browser reports itself offline MUST NOT use up the retry budget.
- The body of `/v1/batch` and `/v1/errors` MUST carry `sent_at`, the ISO-8601 time the request was built, by the sender's clock, in every SDK: a server's clock drifts too. Ingest corrects only the records whose timestamp falls outside its window (`batch.timestampWindow`), by the difference between `sent_at` and its own clock rounded to whole minutes. A record inside the window keeps the timestamp it was captured with, so a record resent days later from a persisted queue still de-duplicates (section 15.4), and a phone set an hour ahead is still not refused.
- **A first-party tunnel**, which sends ingest traffic through the app's own domain (`tunnelRoute` in Next.js), is a route handler the app adds, never a rewrite. It forwards the body, `Content-Type`, `Content-Encoding` and the key, and nothing else: never the visitor's cookies. When ingest cannot be reached it answers `503`, so an outage is never a `500` on the customer's domain.

### 15.3 OTLP

Requests to `/v1/logs` and `/v1/traces` carry the secret key in `Authorization: Bearer`, never in the query string, and follow OTLP/HTTP: retry `429`, `502`, `503` and `504` with backoff and `Retry-After`; `400` is final; a `partial_success` is never retried. A `403` holds logs and spans for one hour and then tries again; it never stops events, errors or check-ins. OTLP answers `403` for the monthly caps and a full disk, which end, and for a key without the `otlp` scope, which a retry an hour later costs nothing. OTLP bodies are `google.rpc.Status`, so the SDK never reads an ingest envelope here. A backend SDK given a publishable `tsl_pk_` key sends no OTLP and says so once.

### 15.4 Idempotency

`event_id` and `timestamp` are minted **once, at capture**, and reused on every retry. The events table de-duplicates on its whole sorting key, so a re-derived timestamp defeats it. Delivery is at least once.

- `track` and `captureException` take `eventId` (a UUID) and `timestamp` from the caller and send them as given, so a retried job sends the same records again: a UUID v5 of the job's id and the event's name, for example.
- Timestamps are RFC 3339 in UTC with exactly millisecond precision: `2026-12-10T09:30:00.123Z`.
- Durations come from a monotonic clock, timestamps from the wall clock.

---

## 16. Queue, shutdown and serverless

### 16.1 The queue

- `maxQueueSize` caps the records queued: 1,000 in clients, 10,000 in backends. `maxQueueBytes` caps their size as serialised UTF-8: 1 MiB in clients, 16 MiB in backends, across every category. Without a byte cap a thousand errors at full size pin about 300 MB.
- **Logs and spans have a queue of their own**, with its own `maxQueueSize`, and never evict an event, identify, error or check-in. When `maxQueueBytes` is reached the oldest span goes first, then the oldest log, then the oldest event; an error goes only when nothing else is left. A log or span that finds no log or span to evict is itself dropped. Each drop is counted `queue_overflow`.
- Check-ins wait in a queue of their own, at most 100 (section 11).
- A capture never blocks on a full queue or on a lock held across I/O. Dropping from a full queue costs O(1), amortised.
- `client` The queue MUST persist (localStorage in browsers, disk on mobile), capped by `maxQueueSize`, `maxQueueBytes` and age (7 days, the server's timestamp window). Persisted records keep their `event_id` and `timestamp`, and are stored redacted. The persisted queue is keyed by the project key and the host, so a changed key or a second project on the same origin never sends another project's records. On a storage quota error the queue stays in memory for that page, and no key outside `tsl_` is touched.
- `backend` The queue is in memory. A backend SDK MUST NOT write to disk unless the app asks for a spool.

### 16.2 `flush` and `close`

Both return a boolean (a promise of one in JavaScript) with **one meaning**: every record that was queued when the call started was accepted.

| Situation | `flush()` | `close()` |
|---|---|---|
| Nothing queued | `true` | `true` |
| All accepted | `true` | `true` |
| A record rejected (`400`, or listed in a `202`'s `errors`) | `false` | `false` |
| A record still pending, retrying or held | `false` | `false`, counted `send_error` |
| Stopped after `401`, `403` or `3xx` | `false` | `false` |
| Disabled or never configured | `true` | `true` |

- A stopped client answers `false` even with nothing queued.
- `flush` is reusable, and covers the records queued when it was called. `close` refuses new work at once, spends one total budget (`shutdownTimeoutMs`), releases what it holds once, and every later or concurrent `close` returns **the same outcome**.
- An explicit `flush` tries again at once what only the local backoff holds: the escalating schedule and the 10 s floor of a `408` or a `503` without `Retry-After`. A wait a header set (`Retry-After`, `X-RateLimit-Categories`), a monthly cap and a network wait (section 15, rule 7) still hold, and `flush` returns `false` while they do.
- A `false` is telemetry news, not an application failure. Never throw it.
- A capture never waits on the network. An automatic flush started by a capture is bounded by `shutdownTimeoutMs`, not by one request timeout per queue.

### 16.3 Processes

- `server` A backend SDK MUST notice a fork (the process id changed) and start a new sender in the child with an empty queue: Celery prefork, gunicorn `--preload`, Puma and Sidekiq clusters, PHP's `pcntl_fork`. The parent keeps its own. A lock a parent's thread held at the fork is replaced in the child, and the child of a closed client stays closed.
- `server` Runtimes with a process per request (PHP-FPM) send after the response, through `fastcgi_finish_request` or the framework's terminate event, so the visitor never waits. They share a hold across requests (on a web SAPI in APCu, else as a timestamp in a temporary file; a CLI worker holds it in memory) and open no connection while it lasts: a down ingest must not add a timeout to every response and exhaust the worker pool.
- `server` **Signals.** With `handleSignals` (`true`), on `SIGTERM` or `SIGINT` the SDK flushes within `shutdownTimeoutMs`, then lets the signal do what it would have done: the default action is raised again, and `SIGTERM` exits with 143. It installs no handler when the app has its own, and never keeps a process alive. Containers stop with `SIGTERM`, so without this every deploy loses the queue.
- `server` On normal exit the SDK flushes within one deadline for the whole process, `shutdownTimeoutMs`, spent in order: errors, events, then logs and spans. After a crash it reports the error in the first request of that flush, flushes, then lets the process die as it would have.
- `server` Where the runtime cannot start a thread at exit (Python 3.12 and later), the exit flush sends on the calling thread.
- `server` Processes that skip exit hooks (RQ's `os._exit`, Resque's `exit!`, Celery's `max_tasks_per_child`, PHP workers outside a framework adapter) flush after each job.

### 16.4 Serverless and edge

- `edge` A capture registers its send with the platform's `waitUntil` (Workers, Vercel, Supabase's `EdgeRuntime.waitUntil`, Next.js `after`), so the response is not held.
- `edge` `withTasalio(handler)` wraps a fetch-style handler: it opens a scope from the request, captures what the handler throws (and throws it on), sends the request span, and flushes in `waitUntil`.
- `edge` On AWS Lambda and similar, the wrapper flushes before the handler returns, bounded by `shutdownTimeoutMs`. After a thaw it sends once, not once per tick it missed.
- `edge` Records are sent at the end of the response. A request never waits on another request's send, timer or promise, and every response body the SDK receives is read or cancelled.

---

## 17. Consent and storage

`client`

- `consent` is `granted`, `pending` or `denied`. `optIn()` and `optOut()` change it. The decision survives `reset()` and is shared across tabs.
- While `pending` or `denied`, the SDK MUST NOT write cookies or storage and MUST NOT record replay. The one exception is the decision itself: `optIn()` and `optOut()` store it under `tsl_consent`, so it survives `reset()` and reaches other tabs. With `cookielessMode: 'always'` not even that is stored.
- While `pending`, and while `denied` when `cookielessMode` is `on_reject`, events are sent **cookieless**: no `device_id`, no `session_id`. The server counts the visitor with a daily-rotating hash (api.md §5.6). With `cookielessMode: 'never'` nothing is sent until `optIn()`. With `always`, nothing is ever stored, consent or not.
- Errors MAY be sent without identity in every state except `denied` with `cookielessMode: 'never'`.
- `optOut()` drops every queued event and identify that carries identity, in memory, in storage and in retries, each counted `consent`. Queued errors lose their identity, or are dropped where errors are not sent. `optIn()` never sends what was dropped.
- Writing the decision MUST NOT probe cookie domains or write any other key.
- With `cookielessMode: 'never'`, `optIn()` sends the landing page view once, with the context captured when the page loaded.
- The SDK SHOULD honour Global Privacy Control and Do Not Track when `respectDoNotTrack: true`, treating them as `denied`.
- Storage keys start with `tsl_` and are listed in the README. `persistence` is `localStorage+cookie`, `cookie`, `localStorage` or `memory`. On mobile it is `storage` (the app's own storage, such as AsyncStorage) or `memory`, and there are no cookies. The identity cookies in section 4.4 are the only ones a backend reads.

Fixtures: [`fixtures/consent.json`](fixtures/consent.json).

---

## 18. Sampling

- Deterministic sampling uses FNV-1a, 32-bit, over the UTF-8 bytes of the unit, divided by `0xFFFFFFFF`, as in [`fixtures/sampling.json`](fixtures/sampling.json). A record is kept when that number is below the rate.
- The unit is `user_id`, else `device_id`, for events; `<session_id>:replay` for replay, and `<session_id>:replay-error` for its error rate; the `trace_id` for traces. So one person is in or out of a funnel in every SDK they touch.
- `tracesSampler`, where an SDK has it, is called once for each root span without an incoming `traceparent`, with the span's name and the attributes known when it starts: on a request at least `http.request.method`, `http.route` and `url.path`. The rate it returns, clamped to 0..1, replaces `tracesSampleRate` for that trace. An incoming sampled flag always wins, and child spans follow their root.
- Errors are sampled at random per occurrence.
- A sampled-out record is counted `sample_rate`.

---

## 19. Privacy and redaction

Every SDK redacts what it sends, on every surface, before anything is queued. A customer relies on the SDK to keep a secret from reaching Tasalio: the server runs the same value patterns as a second line, but never filters by key on the analytics path (api.md §14).

### 19.1 Never sent

- Request and response bodies, whatever `sendDefaultPii` says.
- The arguments and local variables of a frame.
- Cookies. A backend reads the identity cookies (section 4.4) and sends none.
- IP addresses, and the headers that carry them, unless `sendDefaultPii` is `true`. The server never stores a raw IP either way.
- The machine's host name, unless the app sets `serverName`.
- A value in the SDK's own log lines. A line names the key, the type and the reason; only `debug: true` shows values.

### 19.2 Keys

- A value under a key that matches the built-in list becomes `[Filtered]`; the key stays. The list is `contracts/redacted-keys.json`, generated from the server, and holds at least `password`, `passwd`, `pwd`, `secret`, `token`, `auth`, `authorization`, `api key`, `apikey`, `private key`, `jwt`, `bearer`, `session`, `session id`, `sessionid`, `sid`, `cookie`, `set cookie`, `csrf`, `xsrf`, `credential`, `credentials`, `card number`, `cvv`, `ssn`, `iban`.
- A key is split into lowercase words at `_`, `-`, `.`, spaces and case boundaries: before a capital that follows a lowercase letter or a digit, and before the last capital of a run of capitals that a lowercase letter follows. So `userToken` is `user token` and `AWSSecretKey` is `aws secret key`. It matches when an entry's words appear in it as a run. So `user_token` and `X-Api-Key` match, while `author`, `inside`, `spinner` and `cache_key` do not.
- `redactedKeys` adds entries, never removes one. An entry is words, matched as above, or a pattern (the language's own regular expression), which matches anywhere in the key as written.
- **Framework filter lists add to `redactedKeys`** with the framework's own meaning: Rails' `filter_parameters` (a string or symbol matches as a case-insensitive substring, so `:passw` catches `password`; a Regexp is a pattern; a Proc is skipped), Laravel's `$dontFlash` and Symfony's form-login `password_parameter` (exact names: `password_confirmation` filters that key and no other), and the names Django's `sensitive_post_parameters` gives the current view, which are entries of the key list, matched as words for that request. Read as whole words, `:passw` and `_key` would match nothing.

### 19.3 Values

- **Value patterns.** Every string the SDK sends passes the patterns in `contracts/redact-patterns.json`, generated from the server, which runs the same set. They are RE2-safe, so every language runs them as written, and they run in the contract's order over every string of at least `minBytes` (8) bytes. A pattern with a `check` replaces a match only when the check passes. Each match becomes the contract's `mask`, `[Filtered]`, and the rest of the string stays. They cover PEM private keys, URL userinfo, secret query parameters, `key=value` and `"key": "value"` secrets, JWTs, Tasalio's own `tsl_sk_` and the key formats of common payment, cloud, code-hosting, messaging and AI providers, `Bearer` and `Basic` credentials, card numbers that pass Luhn and IBANs that pass mod-97.
- Left out on purpose: email addresses, IP addresses, national ids and high-entropy strings. Each breaks identity or cannot be matched alike in every language.
- The patterns never run on an exception's type, a frame's file, function or module, an event name, an id (user, device, session, trace, span, event) or a key.
- **`redactValues`**: literal strings of at least 8 bytes, replaced wherever they appear, before the patterns, and never logged. The SDK always adds its own key.
- **`redactEnvValues`** (`server` `edge`, `true`): at `init` the SDK adds to `redactValues` the value of every environment variable whose name matches the key list (`STRIPE_SECRET_KEY`, `DB_PASSWORD`, `PAYMENT_WEBHOOK_SECRET`), when the value is at least 12 bytes and not all digits. `PWD` and `OLDPWD` are never added: they match `pwd`, and their value, the working directory, would filter every path in every stack. It is the only guarantee for a secret with no recognisable shape.
- **Redact before cutting.** A string is cut to its limit plus 1 KiB, redacted, then cut to its limit, so a JWT or a PEM block that straddles the limit cannot slip past the pattern that would have caught it.
- [`fixtures/privacy.json`](fixtures/privacy.json), kind `text`, are the cases; the contract and the cases change together.

### 19.4 Request headers

`server` `edge` With `sendDefaultPii: false`, an SDK that records an incoming request's headers MUST send only `accept`, `accept-language`, `content-length`, `content-type`, `host`, `referer` and `user-agent`, and the names in `requestHeaders`, matched case-insensitively. Every other header is left out, name and value: an app's own secrets (`X-Api-Key`, `X-Shopify-Access-Token`, signature headers) and the visitor's IP (`X-Forwarded-For`, `CF-Connecting-IP`) have names no list can predict. `referer` is reduced like a span URL.

- With `sendDefaultPii: true` every header is sent.
- Either way, a header whose lowercased name contains `auth`, `token`, `secret`, `password`, `passwd`, `pwd`, `key`, `jwt`, `bearer`, `sso`, `saml`, `csrf`, `xsrf`, `credential`, `session`, `sid`, `identity`, `signature` or `cookie`, or matches `redactedKeys`, has its value replaced by `[Filtered]`, even when `requestHeaders` names it. An IP header still needs `sendDefaultPii`. Every value passes the value patterns.
- Response headers are never sent.

### 19.5 Paths and URLs

- `server` `edge` **Request paths.** A request's `url.path` and the error's request path carry the route template when the framework knows it (`/users/{id}`), else the path reduced. The server-side counterpart of `$route`.
- **Reduced paths and URLs.** A path loses its query and fragment, and each segment, read percent-decoded, becomes `*` when it is all digits, holds an `@`, or is 16 characters or longer and either holds a digit or is made only of hex digits and `-`. A URL loses its userinfo, query and fragment, and its path is reduced the same way. Span URLs (`url.full`), breadcrumb URLs and `referer` are reduced.
- `server` `edge` **Span attributes.** On every span the SDK sends, its own and those of other instrumentations alike, after `beforeSendSpan`: `url.full` and `http.url` are reduced as URLs, `url.path` and `http.target` as paths, and `url.query` passes the value patterns like any other string. `/reset/abcdef0123456789abcdef?token=…` is `/reset/*` whoever made the span.
- `client` **Page URLs** are cut to origin and path, after the campaign parameters in `contracts/campaign-params.json` are read into the event's context. Their path keeps short ids for product analytics, but a segment that holds an `@`, or is 16 characters or longer and holds a digit or only hex digits and `-`, becomes `*`: `/reset-password/7f3a9c2e1b7d4f6088aa` is `/reset-password/*` and `/users/42` stays. This covers every page URL and referrer the SDK sends, recordings included. `pageUrl(url)` SHOULD let the app rewrite a page URL before the SDK reads it.
- `mobile` A screen name that starts with `/` and a deep link are reduced like a page URL, after their campaign parameters are read, so a magic-link token never reaches `$screen_name` or `$url`.
- [`fixtures/privacy.json`](fixtures/privacy.json) has the cases.

### 19.6 Every surface

Keys and values are redacted on every surface an SDK has: exception messages and their causes, captured messages, source context lines, breadcrumb messages and data, event properties, registered properties, traits, tags on the scope and per call, error context, span names and attributes, log bodies and attributes, heartbeat output, request URLs and headers, and replay text, attributes and console lines.

- A span's or log line's own `user.id`, `session.id` and `device.id` are kept, though `session` is on the key list: they are the SDK's identity attributes, not the app's data.
- A breadcrumb is redacted when it is recorded, and again with the record that carries it.

Fixtures: [`fixtures/redaction.json`](fixtures/redaction.json), one scenario per surface.

### 19.7 Normalising runs no app code

Normalising reads data and never runs the app's code. Strings, numbers, booleans, null, lists, the language's plain maps, dates, errors and URLs are converted by the SDK's own code, and a plain map is read through its own data properties only. Any other object becomes its type or class name. Never a getter, `toJSON`, `toString` or `inspect` (JavaScript), `repr`, `str` or `__getattr__` (Python), `__toString`, `jsonSerialize` or `__get` (PHP), `to_s`, `inspect`, `to_json` or `as_json` (Ruby), `String` or `MarshalJSON` (Go), `Display`, `Debug` or `Serialize` (Rust). Reading an error's message the language's own way is the one exception. A Django `QuerySet` runs a query when printed, and an Eloquent model's appended attributes run queries when serialised. A framework request object is reduced to its method and route. A framework's proxy object (Flask's `request`, Werkzeug's `LocalProxy`) is an unknown object like any other: it is sent as its type name, never unwrapped, so reading it outside its context cannot raise.

Fixtures: [`fixtures/hostile.json`](fixtures/hostile.json), kind `side_effect`.

---

## 20. Nothing fails silently

Every drop, refusal and no-op MUST produce a warn-level log, a return value that shows it where there is one, and a count in the next client report. The server's answers are surfaced too: `traits_dropped`, `identify_ignored` and `errors` from `/v1/batch`; `suppressed` and `capped` from `/v1/errors`.

- What the SDK drops before sending travels in `client_report.discarded`, one `{ reason, category, quantity }` per bucket. Reasons and categories are `limits.json` `reports`, and the reason `consent` for records `optOut()` dropped (section 17); the server ignores any other.
- `client_report.overhead` SHOULD say what the SDK cost its host since its last report, as api.md §5 defines it: `init_ms`, `capture_p99_ms`, `longest_task_ms`, `queue_high_water`, `requests`, `bytes_raw` (before compression) and `bytes_sent`, each a number of at least 0, the ones the SDK measures (`limits.json` `reports.overhead`). The server sums them per SDK and version, so a release that costs more shows up and `min_sdk_version` can stop it.
- Counts MUST reach the server even when nothing else is sent: a report-only send within a minute of a drop, and one on page hide or `close`. A report is committed only when the request carrying it is accepted. An explicit `flush` with nothing queued still sends pending counts.
- Logging is rate-limited and de-duplicated: once per cause per minute, so a render loop cannot flood a console. A logging failure MUST NOT recurse into the SDK.
- With `debug: true` the SDK logs every drop, hold and response code at debug level.
- The SDK writes through the app's own logger when given one (`logger` option, PSR-3, Python `logging`, Ruby `Logger`, Go `slog`, Rust `tracing`).
- Each SDK SHOULD offer a test command or call (`tasalio:test` in Laravel and Symfony, `python -m tasalio test`, `rails tasalio:test`) that sends an error, an event, a log and a span, and prints what the server answered for each.

---

## 21. Never break the host

An SDK failure is the SDK's problem. **Nothing an SDK does may throw into, reject into, crash, stall or change the behaviour of the app it is installed in**, whatever it is handed and whatever state the network, disk or runtime is in.

- **Every public entry point is guarded**, including the small ones: construction, every method of the client and of anything it hands out (a scope, a span), the framework adapters and the helpers. The guard covers the first touch of an argument: reading `options.x` on `null`, or a typed parameter refusing an integer id, is the app's call failing on the SDK's line. Where a language checks types before the body runs, the public signature accepts anything.
- **A wrong argument is a logged no-op.** `withScope(notCallable)` returns nothing and logs. The only thing that passes through is what the app itself threw.
- **Hostile values are survived**: cycles, accessors and serialisers that throw, values with no JSON form, multi-megabyte strings, nesting deep enough to exhaust a stack. Normalising is bounded by depth and by total nodes, and runs no app code (section 19.7). A body is always strict JSON: `NaN` and `Infinity` are sent as `null`.
- **Calls from inside the SDK never re-enter it.** A capture, track or flush made from a `before*` hook, a logger the SDK writes to, the transport or an integration is queued and returns at once. It never blocks on or re-enters the sender, and a `flush` made there returns `false` at once.
- **A wrapper is transparent.** A patched `fetch`, XHR, `console`, history method, error handler or framework hook calls the original with the original arguments, returns what it returned, and fails the way it would have failed. A middleware always hands on, and passes the app's own error, never the SDK's.
- **No promise the SDK creates may reject unhandled**, including one derived from the caller's.
- **Nothing blocks longer than asked.** A capture never waits on the network.
- **Bundler plugins follow the same rule.** An upload from a bundler plugin that fails warns and lets the build finish; failing the build is opt-in (`strict`). Maps are deleted after upload only when the upload succeeded. Commands are the opposite case, whether a person or a CI step runs them (`login`, `doctor`, `sourcemaps upload`, `releases`, `deploys`): they fail with a sentence and a non-zero exit, and `--soft` makes a failed upload a warning.

Fixtures: [`fixtures/hostile.json`](fixtures/hostile.json). Each SDK runs every case that applies with a host that treats any warning as fatal, and asserts that the call returned, nothing was thrown or rejected until the client closed, and the host function it stood in front of still did its job.

---

## 22. Remote config

- A client SDK, and a backend SDK with a long-lived process, SHOULD read `GET /v1/config` once at start, in the background, cached for its `max-age`, and fall back to local options when it fails.
- The server can turn things **down**: `enabled: false`, a product off in `services`, a lower sample rate. The SDK MUST obey. The server can fill an option the code left unset, and MUST NOT raise one the code set.
- Each fetched config replaces the last one. A config that no longer turns something down restores the code's own value: a product back on, `enabled` back to true, a sample rate back up to the rate the code set and never above it. A process that ran through one paused week does not stay dark until it restarts.
- `min_sdk_version` maps a `$lib` to a version. An SDK whose own `$lib` is listed with a higher version than its own goes inert and warns once. This is the kill switch for a broken release.
- Runtimes without a long-lived process (PHP-FPM, Lambda) MAY skip it and rely on `403` and `429`.

Fixtures: `fixtures/config.json`.

---

## 23. Packaging and releases

- **No third-party code.** A package depends only on the platform's standard library and on what it integrates with: its framework, the runtime's own types, OpenTelemetry for an OpenTelemetry integration. Nothing third-party is bundled into a build either. JSON, compression, stack parsing, web vitals and other utilities are written in the SDK. Build tools are not shipped and are pinned. The exceptions, where rewriting a whole library would cost more than it protects: session replay records with rrweb's recorder (`@rrweb/record`, pinned); Flutter uses the Flutter team's `path_provider` for the app's storage folder; Rust sends over the HTTP client the app already has (`reqwest` or `hyper`, chosen by feature) and compresses with `flate2`, the Rust project's own gzip crate.
- **MIT**, with `LICENSE` and the licence field in the manifest.
- **The manifest is the version authority.** The `$lib_version` the SDK sends is tested equal to it, and a release tag that disagrees fails the publish.
- `$lib` is `tasalio-<language or package>`: `tasalio-browser`, `tasalio-node`, `tasalio-php`, `tasalio-python`, `tasalio-ruby`, `tasalio-go`, `tasalio-rust`, `tasalio-react-native`, `tasalio-flutter`. The server treats every `tasalio-*` name except `tasalio-browser`, `tasalio-react-native` and `tasalio-flutter` as a backend.
- The release is detected when unset, in this order: `TASALIO_RELEASE`; then the hosting platform: `VERCEL_GIT_COMMIT_SHA`, `CF_PAGES_COMMIT_SHA`, `RENDER_GIT_COMMIT`, `RAILWAY_GIT_COMMIT_SHA`, `HEROKU_SLUG_COMMIT`, `HEROKU_BUILD_COMMIT`, `SOURCE_VERSION`, `KAMAL_VERSION`, Laravel Forge, Cloud and Vapor's own; then CI: the pull request's head commit on GitHub Actions pull requests and `GITHUB_SHA` otherwise, `CI_MERGE_REQUEST_SOURCE_BRANCH_SHA`, `CI_COMMIT_SHA`, `BITBUCKET_COMMIT`, `CIRCLE_SHA1`, `BUILD_SOURCEVERSION`, `CODEBUILD_RESOLVED_SOURCE_VERSION`, `AWS_COMMIT_ID`, `BUILDKITE_COMMIT`, `DRONE_COMMIT_SHA`, `SEMAPHORE_GIT_SHA`, `CIRRUS_CHANGE_IN_REPO`, `CM_COMMIT`, `GIT_CLONE_COMMIT_HASH`, `TRAVIS_PULL_REQUEST_SHA`, `COMMIT_REF`; then the generic `GIT_COMMIT` and `BUILD_VCS_NUMBER`; then `git rev-parse HEAD` at build time where the SDK has a build step. An empty value is skipped, and so is an unexpanded template: a value that is wholly `$NAME`, `${NAME}`, or its own variable's name. Never `FLY_IMAGE_REF`, which holds a slash the server refuses. The CLI uses the same order, so uploads and events agree. Fixtures: [`fixtures/release.json`](fixtures/release.json).
- A mobile app's release is `<bundle version>+<build number>` (`CFBundleShortVersionString+CFBundleVersion`, `versionName+versionCode`), the name the CLI's Xcode, Gradle and Expo hooks upload maps under. An over-the-air update (EAS Update) keeps the release and is told apart by its update id in the context; its frames still resolve, by debug id. Where the SDK cannot read the build number at run time, the app passes `release`.
- A change to what is sent is a minor release at least, listed under "Behaviour" in the changelog. A removal comes only in a major, after one minor of deprecation warnings.
- A prerelease publishes to a non-`latest` tag. Releases are published from CI with provenance where the registry supports it.
- The script tag loads an exact, immutable version with `integrity` and `async`, never a URL that updates itself: one bad release must not reach every site at once.
- Published packages stand alone: nothing in them points at this repository.

---

## 24. Docs and install

- Each SDK's README has: install, a one-file setup per framework, every option (generated from the options type), `reset()` on logout, `flush` and `close` for serverless, consent, the default integrations, and its numbers against the budgets of section 27. A mobile SDK's README says which crashes it captures and which it does not: native crashes, ANRs, out-of-memory kills.
- An SDK that runs bundled JavaScript (browser, Node, React Native) reads the debug-id registries: `_tasalioDebugIds`, then `_sentryDebugIds` from builds stamped by other vendors' tools, then `_debugIds`, where Next.js 16's Turbopack registers its own. Each maps a stack trace taken where the id was registered to the id; a frame whose file matches that stack's file gets the id. Where the first registry has an entry for a file, the later ones are not read for it. React Native frames name the bundle as Hermes reports it (`address at index.android.bundle:1:9`), and match the same way.
- Each framework adapter has an example app that CI builds and runs against the mock ingest.
- The install guide the Tasalio agent reads (`get_install_guide`) is kept in the Tasalio server and tested against the list of published packages.
- An SDK ships its agent guidance where its ecosystem looks: a Laravel Boost guideline in the PHP package, an `AGENTS.md` snippet in the README.

---

## 25. Conformance

- Every SDK MUST run every fixture case whose capability it has, asserting only on what it sends, never on internal state.
- Capabilities: `common` (every SDK), `server` (backend scopes, several clients), `browser` (page-owned identity; `mobile` runs these too), `mobile` (the app lifecycle: install, update, deep links), `consent`, `replay`, `otlp` (logs and traces), `heartbeats`, `scheduler` (scheduler hooks), `config`, `native-crashes` (a mobile SDK that captures crashes below its language runtime), and `propagation` (outgoing requests through the SDK's own instrumented client, the pseudo-step `request`).
- Each SDK commits a `tasalio-spec.json` at its root ([schema](schema/tasalio-spec.schema.json)): the spec version it implements, its capabilities, and every skipped case with a reason. A typed language skips a hostile case whose input its types cannot hold, with the reason `type system`.
- Each SDK vendors this repository's `contracts/` and `fixtures/` with `bin/sync <sdk-dir>`, and its CI runs `bin/sync --check` so a stale copy fails.
- The contracts are generated from the Tasalio server, never typed by hand.
- The mock ingest in [`mock-ingest/`](mock-ingest) plays responses and records requests for the e2e apps. Its fault modes (`hang`, `drip`, `headers-then-stall`, `reset`, `garbage`, `slow-accept`, `close-idle-sockets`) are shared by every SDK's transport tests.
- The Sentry SDK compatibility apps in [`sentry-compat/`](sentry-compat) run weekly against a local Tasalio.

## 26. Done

An SDK is complete for Tier 1 when:

1. It is published under its `tasalio` name and the install guide lists it.
2. It passes every fixture it has the capability for, and `skipped` holds only cases that do not apply.
3. It covers errors (automatic and manual, with source maps or debug ids where code is minified), events, identity and traits, logs through the language's own logger, traces with its own tracer, and heartbeats. A browser SDK also covers web analytics, web vitals, replay and trace propagation.
4. Every framework it lists works with one import and one line of config, proven by an e2e app.
5. A fresh coding agent, given only the install guide, installs it and sees all four products arrive, with no human edits.
6. It meets the budgets of section 27 in CI.

---

## 27. Performance

An SDK's cost is part of its contract. Each budget is measured in CI on the standard workloads, and the README publishes the numbers from that run.

| Measure | Budget |
|---|---|
| `track` | 10 µs, 4 KiB allocated |
| `captureException` | 100 µs for the first of its kind, 5 µs when deduplicated |
| Middleware, per request | 20 µs p50, 100 µs p99, 8 KiB allocated |
| Sending | 5 µs of CPU per record |
| The queue at 1,000 records of 1 KiB | 2 MiB |
| `server` PHP: memory held during `track`, during the middleware | 8 KiB, 16 KiB |
| `browser` `init` at 4x CPU throttling | 10 ms |
| `browser` `track` at 4x CPU throttling | 0.2 ms median, 0.6 ms p95 |
| `browser` Added to an interaction by every default integration, at 4x throttling | 2 ms |
| `browser` Core bundle, gzipped | 24 KiB in an app, 26 KiB as the script tag |
| `mobile` `track` on the UI thread | 0.5 ms |

- **Gates.** A deterministic counter fails CI past its budget in the table, and fails a pull request at the base branch's value plus 10%: allocations per call, bytes at the queue cap, requests per 1,000 events, connections opened. A browser bundle that grows by more than 500 B gzipped fails unless the pull request is labelled for it. Timings vary by machine, so they have no absolute gate: they are compared base against head on every pull request and fail only at twice the base.
- `browser` `init` costs one cookie read, the first storage access, the first random bytes and its listeners, all cold; a `track` p95 is set by cold first calls and garbage collection. The bundle budget pays for the 1.5.0 rules (value redaction and its patterns, click rules, separate queues with byte caps); click detection is not lazy-loaded, since that would cost a request per page and miss early clicks.
- `server` PHP measures memory held rather than allocated: it encodes each record when it is queued, so no app object outlives the capture. Node gzips request bodies at level 3 to stay within the sending budget.
- **The capture path reads no storage.** `client` Identity lives in memory, refreshed from storage events at most once a second. Writes are coalesced, at most one per key a second.
- **Persisting costs only the new records.** The queue is never rewritten whole, and no synchronous write on the main thread is over 64 KiB.
- **Input handlers do O(1) work.** A click, scroll or key handler reads the time and the target, and builds its record after the next paint. No layout is read per scroll event.
- **Compression stays off the UI thread**, or takes at most 16 KiB per call on it.
- **Idle costs nothing.** An idle client sets no recurring timer, a backend one at most. Timers run outside framework zones and never keep a process alive. No public call makes a synchronous network request.
- **Parsers are linear and capped.** A raw stack is cut to 4 × `errors.maxStackRawBytes` before parsing, a SQL statement to 16 KiB before masking.
- **Under a hanging ingest** (fault `hang`) the thread count stays constant, capture latency stays within 10% of a healthy ingest, memory stays within `maxQueueBytes`, and `close` returns within `shutdownTimeoutMs` plus 100 ms.
- **Replay.** A full snapshot of 10,000 nodes takes at most 100 ms, and mutation work at most 16 ms per task. A full snapshot over 300 ms at 4x throttling stops the recording. Nothing is written to storage per mutation.
- **In the field**, `client_report.overhead` (section 20) shows what each release costs.
- **Soak.** Nightly, 30 minutes at 200 requests a second against a mock ingest that switches between healthy and `hang` every 5 minutes: the heap grows at most 1 MiB per 10 minutes and the thread count stays constant. In the browser, 10,000 route changes in a single-page app retain no detached DOM node.
