# Contributing to Hytrax GTM

Thanks for helping build a safe, evidence-grounded GTM system.

## Before you start

Read:

- [`README.md`](README.md) for setup, routes, deployment, and the current pilot boundary.
- [`docs/agentic-gtm-control-plane.md`](docs/agentic-gtm-control-plane.md) for the agent lifecycle and approval model.
- [`SECURITY.md`](SECURITY.md) for credential, evidence, and outreach safety rules.

## Development workflow

1. Create a focused branch from `main`.
2. Keep changes within the smallest relevant workspace package.
3. Do not commit `.env`, `.dev.vars`, provider credentials, browser cookies,
   OAuth tokens, or generated build/runtime directories.
4. Add or update tests for contract, policy, graph, connector, API, or browser
   behavior changes.
5. Run the complete local gate before opening a pull request:

   ```powershell
   pnpm format:check
   pnpm typecheck
   pnpm test
   pnpm build
   uv run --project services/research --locked pytest services/research/tests -q
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/control-plane-smoke.ps1
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-browser-direct.ps1
   ```

6. Describe the user impact, evidence/policy implications, and known limits in
   the pull request.

## Connector contributions

A connector is not complete when an SDK call works. It must expose a typed
manifest and capability list, use least-privilege authorization, redact audit
payloads, support bounded retries and idempotency, validate inbound webhooks,
and fail closed when an approval is missing, expired, or stale. Add a fixture
that proves rejected and changed approval snapshots cannot reach execution.

Never place provider secrets in LangGraph state, queue payloads, logs, tests,
fixtures, or source files. Use fake provider IDs and deterministic fixtures.

## Website and research changes

Treat every page, upload, search result, social profile, and provider response
as untrusted data. Preserve provenance and content hashes. Keep public contact
links marked `unverified`; they are not consent. Maintain SSRF protections,
page/byte/time budgets, and redirect validation when changing fetch behavior.

## Commit and pull request style

- Use a short imperative commit subject, for example `Add approval queue API`.
- Keep pull requests focused and explain migrations or deployment changes.
- Include the exact validation commands and results.
- Call out any new provider scopes, data retention, or external state changes.

## Questions and security

Use a GitHub discussion or issue for ordinary design questions. Do not disclose
security vulnerabilities, credentials, personal data, or provider incidents in
public issues; follow [`SECURITY.md`](SECURITY.md) instead.
