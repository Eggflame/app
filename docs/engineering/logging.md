# Logging

The app and the redirect service run on Cloud Run in the `eggflame` GCP project. Logs go to Cloud Logging, and errors with a stack go to Error Reporting.

## Cloud Logging and Error Reporting quirks

- A JSON line becomes a structured `jsonPayload` entry. A line with only `message` and `severity` becomes plain `textPayload`, so put context in fields, not only in the text.
- Error Reporting picks up an entry by its top-level `stack_trace` field, which must hold the V8 `error.stack`. A nested `err.stack` alone is not enough.
- The logger masks a field named `email` and any email address inside an error under `err` or `error`, its cause and its fields. It masks nothing else: the text of a log message, IBANs and tax ids pass through, and server actions log every thrown error. Keep personal data out of both.

## Next.js output

- Next.js prints every request error with `console.error` and only then calls `onRequestError`. No setting turns that print off, so the console is routed through the logger in production and skips errors the hook already logged.
- The startup banner (`▲ Next.js`, `Local`, `Network`, `Ready in`) has no production setting. The `logging` option in `next.config` applies to development only. A custom server would avoid the banner, but it does not work with `output: "standalone"`. The banner is excluded in Cloud Logging instead.

## Exclusion filters

Cloud Run writes request logs outside the container, so the app cannot change them. These exclusions on the `_Default` sink drop noise before it is stored. They are set in GCP, not in this repo.

| Name | Drops | You lose |
|---|---|---|
| `redirect-request-logs` | Every request log of the redirect service. They hold client IPs, and tracked links promise no personal data on disk (see `docs/domain/tracked-links.md`). | Per-request logs. Clicks are still counted in the database. |
| `scanner-404s` | 404 request logs for dotfiles, file-like paths, `php`, `wp-`, `proc` and `graphql` probes, except under `/_next/` and `/api/v0/` | Bot probe history. A probe that does not return 404 is still logged. |
| `nextjs-assets` | Every request log under `/_next/` | Stale chunk 404s after a deploy. |
| `nextjs-startup-banner` | The five Next.js banner lines on each cold start | The `Ready in` startup time. Cloud Run still logs each instance start. |

Request counts, latency and status codes in Cloud Monitoring come from Cloud Run metrics, not logs, so the exclusions do not change them.

A new or changed exclusion takes about five minutes to apply, and it only affects new entries.

```sh
gcloud logging sinks describe _Default --project=eggflame --format="yaml(exclusions)"
gcloud logging sinks update _Default --project=eggflame --remove-exclusions=<name>
```
