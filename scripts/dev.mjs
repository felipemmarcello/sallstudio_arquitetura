import { spawn, spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp } from "node:fs/promises";
import { localAdminEmail, saveAdminPassword, testPassword } from "./admin-password.mjs";

const preview = process.argv.includes("--preview");
const test = process.argv.includes("--test");
const wrangler = "node_modules/wrangler/bin/wrangler.js";
if (!preview && !test) {
  // Detect an existing local panel before starting Vite.
  const origin = "http://127.0.0.1:5173";
  const running = await fetch(origin + "/admin", {
    method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(2000),
  }).then((reply) => reply.headers.get("x-sallstudio-mode") === "read-only").catch(() => null);
  if (running) {
    console.log("O servidor local já está em execução. Abra " + origin + "/admin");
    process.exit(0);
  }
}
if (preview) {
  await access("dist/index.html");
}

let child;
if (test) {
  await mkdir(".wrangler", { recursive: true });
  const state = await mkdtemp(".wrangler/auth-test-");
  const persist = ["--persist-to", state];
  const migrations = spawnSync(process.execPath, [
    wrangler, "d1", "migrations", "apply", "DB", "--local", ...persist,
  ], { stdio: "inherit" });
  if (migrations.status !== 0) process.exit(migrations.status ?? 1);
  await saveAdminPassword(testPassword, { state });
  child = spawn(process.execPath, [wrangler, "dev", "--local", "--ip", "127.0.0.1", "--port", "8796",
    ...persist, "--var", "LOCAL_EMAIL_LOGIN:false", "--var", "ADMIN_EMAIL:" + localAdminEmail], { stdio: "inherit" });
} else {
  child = spawn(process.execPath, ["node_modules/vite/bin/vite.js", ...(preview ? ["preview"] : [])], { stdio: "inherit" });
}

function stop(code) {
  if (process.exitCode !== undefined) return;
  process.exitCode = code;
  child.kill();
}
process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
child.once("error", (error) => { console.error(error.message); stop(1); });
child.once("exit", (code) => stop(code ?? 1));

