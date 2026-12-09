# Changelog

## 1.4.0

- Every SDK sends its key as `Authorization: Bearer <key>`. `X-Tasalio-Key` is gone from the spec and the mock ingest, which now refuses it.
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
