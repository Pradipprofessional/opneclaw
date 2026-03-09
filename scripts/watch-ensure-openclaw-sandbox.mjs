import { spawn } from "node:child_process";
import process from "node:process";

const INTERVAL_MS = Number(process.env.ENSURE_INTERVAL_MS ?? 20 * 60 * 1000);

let running = false;
let timer;

function runOnce() {
  if (running) {
    console.log("Previous ensure run is still in progress; skipping this cycle.");
    return;
  }
  running = true;
  console.log(`\n[${new Date().toISOString()}] Running sandbox ensure...`);

  const child = spawn(process.execPath, ["./scripts/ensure-openclaw-sandbox.mjs"], {
    stdio: "inherit",
    cwd: process.cwd(),
    env: process.env,
  });

  child.on("exit", (code) => {
    running = false;
    if (code === 0) {
      console.log(`[${new Date().toISOString()}] Ensure completed.`);
    } else {
      console.error(`[${new Date().toISOString()}] Ensure failed (exit ${code}).`);
    }
  });
}

function shutdown() {
  if (timer) clearInterval(timer);
  process.exit(0);
}

console.log(`Starting OpenClaw sandbox watcher. Interval: ${Math.round(INTERVAL_MS / 60000)} minutes.`);
runOnce();
timer = setInterval(runOnce, INTERVAL_MS);

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
