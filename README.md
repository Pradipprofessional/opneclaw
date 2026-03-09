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
