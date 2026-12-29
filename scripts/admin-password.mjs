import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { createPasswordSalt, derivePasswordKey, validPassword } from "../lib/auth-password.mjs";

export const testPassword = "Senha-isolada-para-o-teste-2026";
export const localAdminEmail = "admin@sallstudio.local";
const emailPattern = /^[a-z0-9.!#$%&*+/=?^_`{|}~-]+@[a-z0-9.-]+$/;

async function resolveConfiguredAdminEmail(remote) {
  const config = JSON.parse(await readFile("wrangler.jsonc", "utf8"));
  const configured = remote ? config.env?.producao?.vars?.ADMIN_EMAIL : localAdminEmail;
  const fallback = remote ? process.env.ADMIN_EMAIL : undefined;
  return (configured || fallback || "").trim().toLowerCase();
}

export async function saveAdminPassword(password, { remote = false, state, email: providedEmail } = {}) {
  if (!validPassword(password)) {
    throw new Error("Use uma senha com 15 a 512 caracteres.");
  }
  const email = (providedEmail ?? await resolveConfiguredAdminEmail(remote)).trim().toLowerCase();
  if (!emailPattern.test(email)) throw new Error("ADMIN_EMAIL inválido.");
  const salt = createPasswordSalt();
  const passwordKey = await derivePasswordKey(password, salt);
  const verifier = createHash("sha256").update(salt + ":" + passwordKey).digest("base64url");
  await mkdir(".wrangler", { recursive: true });
  const directory = await mkdtemp(".wrangler/admin-password-");
  const file = join(directory, "credential.sql");
  try {
    await writeFile(file, `INSERT INTO admin_credentials (email, salt, verifier)
VALUES ('${email}', '${salt}', '${verifier}')
ON CONFLICT(email) DO UPDATE SET salt = excluded.salt, verifier = excluded.verifier;`, { flag: "wx", mode: 0o600 });
    const args = [
      "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--file", file,
      ...(remote ? ["--env", "producao", "--remote", "--yes"] : ["--local"]),
      ...(state ? ["--persist-to", state] : []),
    ];
    const result = spawnSync(process.execPath, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (result.status !== 0) {
      const detail = result.stderr?.replaceAll(verifier, "[omitido]").replaceAll(salt, "[omitido]").trim();
      throw new Error(detail || "Não foi possível salvar a credencial no D1.");
    }
    return email;
  } finally {
    await unlink(file).catch(error => { if (error.code !== "ENOENT") throw error; });
    await rmdir(directory);
  }
}

async function choosePassword() {
  const silent = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  const controller = new AbortController();
  reader.once("SIGINT", () => controller.abort());
  reader.once("close", () => controller.abort());
  async function ask(prompt) {
    process.stdout.write(prompt);
    try {
      return await reader.question("", { signal: controller.signal });
    } finally {
      process.stdout.write("\n");
    }
  }
  try {
    for (;;) {
      const password = await ask("Nova senha (mínimo de 15 caracteres): ");
      if (!validPassword(password)) {
        console.log("Use uma senha com 15 a 512 caracteres.");
        continue;
      }
      if (password === await ask("Confirme a senha: ")) return password;
      console.log("As senhas não coincidem. Digite a nova senha novamente.");
    }
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Cadastro cancelado.");
    throw error;
  } finally {
    reader.close();
  }
}

async function chooseEmail() {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  reader.once("SIGINT", () => controller.abort());
  reader.once("close", () => controller.abort());
  try {
    for (;;) {
      const email = (await reader.question("E-mail do administrador geral (ADMIN_EMAIL): ", { signal: controller.signal }))
        .trim()
        .toLowerCase();
      if (emailPattern.test(email)) return email;
      console.log("Informe um e-mail válido.");
    }
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Cadastro cancelado.");
    throw error;
  } finally {
    reader.close();
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    if (!process.stdin.isTTY) throw new Error("Abra um terminal interativo para digitar a senha.");
    const remote = process.argv.includes("--remote");
    console.log(remote ? "Cadastro de senha para produção" : "Cadastro de senha para localhost");
    const configuredEmail = await resolveConfiguredAdminEmail(remote);
    const chosenEmail = configuredEmail || await chooseEmail();
    const password = await choosePassword();
    const email = await saveAdminPassword(password, { remote, email: chosenEmail });
    console.log("Senha cadastrada para " + email);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
