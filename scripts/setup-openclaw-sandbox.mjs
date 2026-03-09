import process from "node:process";
import { Sandbox } from "@vercel/sandbox";

const OPENCLAW_PORT = Number(process.env.OPENCLAW_PORT ?? 18789);
const SANDBOX_TIMEOUT_MS = Number(process.env.SANDBOX_TIMEOUT_MS ?? 30 * 60 * 1000);
const START_GATEWAY = (process.env.START_GATEWAY ?? "1") === "1";

function credentialsFromEnv() {
  const token = process.env.VERCEL_TOKEN;
  const teamId = process.env.VERCEL_TEAM_ID;
  const projectId = process.env.VERCEL_PROJECT_ID;
  if (token && teamId && projectId) {
    return { token, teamId, projectId };
  }
  return undefined;
}

async function runAndRequireZero(sandbox, command, args = [], opts = {}) {
  const result = await sandbox.runCommand(command, args, opts);
  const stdout = (await result.stdout()).trim();
  const stderr = (await result.stderr()).trim();

  if (stdout) {
    console.log(stdout);
  }
  if (stderr) {
    console.error(stderr);
  }
  if (result.exitCode !== 0) {
    throw new Error(`Command failed: ${command} ${args.join(" ")} (exit ${result.exitCode})`);
  }
}

async function main() {
  console.log("Creating sandbox...");
  const sandbox = await Sandbox.create({
    runtime: "node24",
    timeout: SANDBOX_TIMEOUT_MS,
    ports: [OPENCLAW_PORT],
    ...credentialsFromEnv(),
  });

  console.log(`Sandbox ID: ${sandbox.sandboxId}`);
  console.log(`OpenClaw port URL: ${sandbox.domain(OPENCLAW_PORT)}`);

  try {
    console.log("\nInstalling OpenClaw...");
    await runAndRequireZero(sandbox, "npm", ["install", "-g", "openclaw@latest"], { sudo: true });

    console.log("\nVerifying OpenClaw installation...");
    await runAndRequireZero(sandbox, "openclaw", ["--version"]);

    if (START_GATEWAY) {
      console.log("\nStarting OpenClaw gateway (detached)...");
      await sandbox.runCommand("openclaw", ["gateway", "--port", String(OPENCLAW_PORT)], {
        detached: true,
      });
      console.log(`Gateway should be reachable at: ${sandbox.domain(OPENCLAW_PORT)}`);
    }

    console.log("\nDone.");
    console.log("The sandbox stays alive until timeout or until you stop it from Vercel.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

main();
