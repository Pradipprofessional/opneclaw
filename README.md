# Vercel Sandbox + OpenClaw

This repo sets up an isolated [Vercel Sandbox](https://vercel.com/docs/vercel-sandbox/sdk-reference), installs OpenClaw inside it, and optionally starts the OpenClaw gateway.

## 1) Install dependencies

```bash
npm install
```

## 2) Provide Vercel auth
Creating sandbox...
Sandbox ID: sbx_FsGhheqictrWsZk1lNm2p0H4jVuh
OpenClaw port URL: https://sb-6rny0xi5ibal.vercel.run
Use one of these:

- OIDC flow (recommended by Vercel Sandbox SDK), for example after `vercel link` + `vercel env pull` so `VERCEL_OIDC_TOKEN` is available.
- Explicit credentials:

```bash
export VERCEL_TOKEN=...
export VERCEL_TEAM_ID=...
export VERCEL_PROJECT_ID=...
```

## 3) Run setup

```bash
npm run setup
```

By default this script:

- creates a `node24` sandbox,
- exposes port `18789`,
- installs `openclaw@latest`,
- verifies `openclaw --version`,
- starts `openclaw gateway --port 18789`.

## Optional env vars

- `OPENCLAW_PORT` (default `18789`)
- `SANDBOX_TIMEOUT_MS` (default `1800000`)
- `START_GATEWAY` (`1` by default; set `0` to only install/verify)

## 4) Auto-ensure every 20 minutes

First sync local gateway config into the repo file:

```bash
npm run sync:gateway-config
```

Use the idempotent ensure script:

```bash
npm run ensure
```

This will:
- reuse the existing healthy sandbox (from `.sandbox-state.json`) when possible,
- create a new sandbox only if the previous one is stopped/unhealthy,
- install OpenClaw,
- copy `openclaw.sandbox.json` into the sandbox as `~/.openclaw/openclaw.json` (if present),
- start the gateway and verify reachability.

To run continuously every 20 minutes:

```bash
npm run watch:20m
```

Optional:
- `ENSURE_INTERVAL_MS` (default `1200000`, 20 minutes)
- `SANDBOX_STATE_FILE` (default `.sandbox-state.json`)
- `OPENCLAW_CONFIG_SOURCE` (default `./openclaw.sandbox.json`)
- `OPENCLAW_SANDBOX_AUTH_MODE` (`none` by default; set `token` if you want token auth)

Notes:
- Vercel Sandbox does not run forever. On Hobby, max runtime is 45 minutes per sandbox.
- The watcher keeps replacing expired sandboxes; it does not extend a stopped sandbox.
- On every new sandbox, the scripts normalize gateway config and always add the sandbox URL to
  `gateway.controlUi.allowedOrigins` plus localhost origins.
