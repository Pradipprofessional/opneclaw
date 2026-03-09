import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const LOCAL_CONFIG = process.env.LOCAL_OPENCLAW_CONFIG ?? path.join(process.env.HOME, ".openclaw", "openclaw.json");
const TARGET_CONFIG = process.env.OPENCLAW_CONFIG_SOURCE ?? path.resolve(process.cwd(), "openclaw.sandbox.json");

function pickConfigSubset(local) {
  return {
    meta: {
      lastTouchedVersion: local?.meta?.lastTouchedVersion ?? "unknown",
      syncedAt: new Date().toISOString(),
      source: "local-openclaw",
    },
    gateway: local?.gateway ?? {
      mode: "local",
      bind: "loopback",
      port: 18789,
      auth: { mode: "none" },
    },
  };
}

async function main() {
  const raw = await fs.readFile(LOCAL_CONFIG, "utf8");
  const local = JSON.parse(raw);
  const next = pickConfigSubset(local);
  await fs.writeFile(TARGET_CONFIG, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  console.log(`Synced gateway config from ${LOCAL_CONFIG} -> ${TARGET_CONFIG}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
