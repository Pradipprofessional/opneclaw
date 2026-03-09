import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Sandbox } from "@vercel/sandbox";

const OPENCLAW_PORT = Number(process.env.OPENCLAW_PORT ?? 18789);
const SANDBOX_TIMEOUT_MS = Number(process.env.SANDBOX_TIMEOUT_MS ?? 30 * 60 * 1000);
const GATEWAY_STARTUP_TIMEOUT_MS = Number(process.env.GATEWAY_STARTUP_TIMEOUT_MS ?? 30000);
const STATE_FILE = process.env.SANDBOX_STATE_FILE ?? ".sandbox-state.json";
const CONFIG_SOURCE =
  process.env.OPENCLAW_CONFIG_SOURCE ?? path.resolve(process.cwd(), "openclaw.sandbox.json");
const SANDBOX_AUTH_MODE = process.env.OPENCLAW_SANDBOX_AUTH_MODE ?? "none";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SETUP_SCRIPT = path.resolve(__dirname, "setup-openclaw-sandbox.mjs");

function credentialsFromEnv() {
  const token = process.env.VERCEL_TOKEN;
  const teamId = process.env.VERCEL_TEAM_ID;
  const projectId = process.env.VERCEL_PROJECT_ID;
  if (token && teamId && projectId) {
    return { token, teamId, projectId };
  }
  return undefined;
}

async function readState() {
  try {
    const raw = await fs.readFile(STATE_FILE, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeState(state) {
  await fs.writeFile(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function runAndRequireZero(sandbox, command, args = [], opts = {}) {
  const result = await sandbox.runCommand(command, args, opts);
  const stdout = (await result.stdout()).trim();
  const stderr = (await result.stderr()).trim();
  if (stdout) console.log(stdout);
  if (stderr) console.error(stderr);
  if (result.exitCode !== 0) {
    throw new Error(`Command failed: ${command} ${args.join(" ")} (exit ${result.exitCode})`);
  }
}

async function waitForGateway(url, timeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const res = await fetch(url, { method: "GET" });
      if (res.ok) return;
    } catch {
      // Retry until timeout.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`OpenClaw gateway did not become reachable within ${timeoutMs}ms at ${url}`);
}

async function assertGatewayProcessRunning(sandbox) {
  const result = await sandbox.runCommand("sh", ["-lc", "pgrep -af 'openclaw gateway' || true"]);
  const stdout = (await result.stdout()).trim();
  if (!stdout) {
    throw new Error("OpenClaw gateway process is not running after startup.");
  }
}

async function isSandboxHealthy(sandbox) {
  if (sandbox.status !== "running") return false;
  try {
    const check = await sandbox.runCommand("openclaw", ["gateway", "health"], { timeout: 15000 });
    const stderr = (await check.stderr()).trim();
    if (stderr) console.error(stderr);
    return check.exitCode === 0;
  } catch {
    return false;
  }
}

function normalizeConfigForSandbox(config, sandboxUrl) {
  const next = config && typeof config === "object" ? { ...config } : {};
  const gateway = next.gateway && typeof next.gateway === "object" ? { ...next.gateway } : {};
  const controlUi =
    gateway.controlUi && typeof gateway.controlUi === "object" ? { ...gateway.controlUi } : {};

  const allowed = new Set(Array.isArray(controlUi.allowedOrigins) ? controlUi.allowedOrigins : []);
  allowed.add(sandboxUrl);
  allowed.add("http://localhost:3000");
  allowed.add("http://127.0.0.1:3000");
  controlUi.allowedOrigins = Array.from(allowed);

  gateway.mode = "local";
  gateway.bind = gateway.bind ?? "loopback";
  gateway.port = OPENCLAW_PORT;
  gateway.controlUi = controlUi;
  gateway.auth = {
    ...(gateway.auth && typeof gateway.auth === "object" ? gateway.auth : {}),
    mode: SANDBOX_AUTH_MODE,
  };
  if (SANDBOX_AUTH_MODE === "none" && gateway.auth.token) {
    delete gateway.auth.token;
  }

  next.gateway = gateway;
  return next;
}

async function maybeApplySandboxConfig(sandbox, sandboxUrl) {
  try {
    const raw = await fs.readFile(CONFIG_SOURCE, "utf8");
    const parsed = JSON.parse(raw);
    const normalized = normalizeConfigForSandbox(parsed, sandboxUrl);
    const content = Buffer.from(JSON.stringify(normalized, null, 2));
    await sandbox.writeFiles([{ path: "/home/vercel-sandbox/.openclaw/openclaw.json", content }]);
    console.log(
      `Applied normalized config from ${CONFIG_SOURCE} (auth=${SANDBOX_AUTH_MODE}, origin=${sandboxUrl})`
    );
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") {
      console.log(`Config source not found at ${CONFIG_SOURCE}; skipping config copy.`);
      return;
    }
    throw error;
  }
}

async function createAndConfigureSandbox() {
  console.log("Creating sandbox...");
  const sandbox = await Sandbox.create({
    runtime: "node24",
    timeout: SANDBOX_TIMEOUT_MS,
    ports: [OPENCLAW_PORT],
    ...credentialsFromEnv(),
  });

  const url = sandbox.domain(OPENCLAW_PORT);
  console.log(`Sandbox ID: ${sandbox.sandboxId}`);
  console.log(`OpenClaw port URL: ${url}`);

  await runAndRequireZero(sandbox, "npm", ["install", "-g", "openclaw@latest"], { sudo: true });
  await runAndRequireZero(sandbox, "openclaw", ["--version"]);
  await maybeApplySandboxConfig(sandbox, url);

  await sandbox.runCommand(
    "openclaw",
    ["gateway", "--port", String(OPENCLAW_PORT), "--allow-unconfigured"],
    { detached: true }
  );
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await assertGatewayProcessRunning(sandbox);
  await waitForGateway(url, GATEWAY_STARTUP_TIMEOUT_MS);
  await runAndRequireZero(sandbox, "openclaw", ["gateway", "health"]);

  await writeState({
    sandboxId: sandbox.sandboxId,
    url,
    port: OPENCLAW_PORT,
    createdAt: new Date().toISOString(),
    ensureScript: SETUP_SCRIPT,
  });
  console.log(`Gateway is reachable at: ${url}`);
  return { sandboxId: sandbox.sandboxId, url };
}

async function main() {
  const state = await readState();
  if (state?.sandboxId) {
    try {
      const sandbox = await Sandbox.get({
        sandboxId: state.sandboxId,
        ...credentialsFromEnv(),
      });
      const healthy = await isSandboxHealthy(sandbox);
      if (healthy) {
        const url = sandbox.domain(OPENCLAW_PORT);
        console.log(`Using existing sandbox: ${sandbox.sandboxId}`);
        console.log(`Gateway is healthy at: ${url}`);
        await writeState({
          ...state,
          sandboxId: sandbox.sandboxId,
          url,
          checkedAt: new Date().toISOString(),
        });
        return;
      }
      console.log(`Existing sandbox ${sandbox.sandboxId} is not healthy; creating a new one.`);
    } catch (error) {
      console.log(
        `Stored sandbox ${state.sandboxId} is unavailable (${error?.message ?? error}); creating a new one.`
      );
    }
  } else {
    console.log("No sandbox state found; creating a new one.");
  }

  await createAndConfigureSandbox();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
