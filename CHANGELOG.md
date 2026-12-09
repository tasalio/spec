# Changelog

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
