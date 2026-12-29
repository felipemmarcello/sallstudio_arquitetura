import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { createPasswordSalt, derivePasswordKey } from "../lib/auth-password.mjs";

test("login sob pressão exige um desafio válido e continua verificando a senha", async (context) => {
  const hostname = "painel.example";
  const origin = "https://" + hostname;
  const siteKey = "site-key-for-local-test";
  const secret = "secret-for-local-test";
  const email = "admin@example.test";
  const salt = createPasswordSalt();
  const passwordKey = await derivePasswordKey("Credencial isolada de teste", salt);
  const sha256 = (value) => createHash("sha256").update(value).digest("base64url");
  const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const build = new URL("../worker/build/", import.meta.url);
  const [source, wasm] = await Promise.all([
    readFile(new URL("index.js", build), "utf8"),
    readFile(new URL("index_bg.wasm", build)),
  ]);
  const scratch = new URL("../.wrangler/", import.meta.url);
  await mkdir(scratch, { recursive: true });
  const storage = await mkdtemp(fileURLToPath(new URL("turnstile-test-", scratch)));
  const used = new Set();
  const worker = new Miniflare({
    ...convertV4MiniflareOptions({
      name: "auth-test",
      modules: [
        { type: "ESModule", path: "index.js", contents: source },
        { type: "CompiledWasm", path: "index_bg.wasm", contents: wasm },
      ],
      compatibilityDate: config.compatibility_date,
      d1Databases: ["DB"],
      bindings: {
        ADMIN_EMAIL: `  ${email.toUpperCase()}  `, LOCAL_EMAIL_LOGIN: "false",
        TURNSTILE_SITE_KEY: siteKey, TURNSTILE_SECRET: secret,
      },
      outboundService: async (request) => {
        assert.equal(request.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
        assert.equal(request.method, "POST");
        const { secret: supplied, response: token } = await request.json();
        assert.equal(supplied, secret);
        const success = token !== "unverified" && !used.has(token);
        used.add(token);
        return Response.json({
          success,
          hostname: token === "wrong-host" ? "other.example" : hostname,
          action: token === "wrong-action" ? "different_action" : "admin_login",
        });
      },
    }),
    enableDevRegistry: false,
    resourcePersistencePath: storage,
    resourceTmpPath: storage,
  });
  context.after(async () => {
    await worker.dispose();
    await rm(storage, { recursive: true, force: true });
  });

  const db = await worker.getD1Database("DB");
  assert.equal((await worker.dispatchFetch(origin + "/api/admin/session")).status, 401);
  const schema = await readFile(new URL("../worker/migrations/0003_admin_password.sql", import.meta.url), "utf8");
  for (const statement of schema.split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
  await db.prepare("ALTER TABLE admin_credentials ADD COLUMN disabled_at INTEGER").run();
  await db.prepare("INSERT INTO admin_credentials(email, salt, verifier) VALUES (?, ?, ?)")
    .bind(email, salt, sha256(salt + ":" + passwordKey)).run();
  const account = "account:" + sha256(email);
  await db.prepare("INSERT INTO admin_login_limits(scope, window, attempts) VALUES (?, unixepoch() / 300, 40)")
    .bind(account).run();

  const login = (token, key = passwordKey, extraHeaders = {}) => worker.dispatchFetch(origin + "/api/admin/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify({ email, password_key: key, turnstile_token: token }),
  });

  // Fetch Metadata bloqueia cross-site e same-site antes de autenticação ou rate limit.
  for (const site of ["cross-site", "same-site"]) {
    const blockedLogin = await login("valid", passwordKey, { "Sec-Fetch-Site": site });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.headers.get("strict-transport-security"), "max-age=31536000");
    assert.equal(blockedLogin.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(blockedLogin.headers.get("vary"), "Sec-Fetch-Site");

    const blockedSession = await worker.dispatchFetch(origin + "/api/admin/session", {
      headers: { "Sec-Fetch-Site": site },
    });
    assert.equal(blockedSession.status, 403);
  }

  // Métodos diferentes de GET/HEAD em /admin/* retornam 405 com cabeçalhos de segurança + Turnstile CSP.
  const disallowedAdminMethod = await worker.dispatchFetch(origin + "/admin/login", { method: "POST" });
  assert.equal(disallowedAdminMethod.status, 405);
  assert.equal(disallowedAdminMethod.headers.get("allow"), "GET, HEAD");
  assert.equal(disallowedAdminMethod.headers.get("strict-transport-security"), "max-age=31536000");
  assert.equal(disallowedAdminMethod.headers.get("referrer-policy"), "no-referrer");
  assert.equal(disallowedAdminMethod.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(disallowedAdminMethod.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.match(disallowedAdminMethod.headers.get("content-security-policy"), /frame-src https:\/\/challenges\.cloudflare\.com/);

  for (const token of [undefined, "unverified", "wrong-host", "wrong-action"]) {
    const reply = await login(token);
    assert.equal(reply.status, 429);
    assert.equal((await reply.json()).turnstile_site_key, siteKey);
    assert.equal(reply.headers.get("set-cookie"), null);
  }
  assert.equal((await login("valid-but-wrong-password", sha256("incorrect"))).status, 401);
  assert.equal((await login("valid-but-wrong-password")).status, 429);
  const verified = await login("valid", passwordKey, { "Sec-Fetch-Site": "same-origin" });
  assert.equal(verified.status, 200);
  const cookie = verified.headers.get("set-cookie");
  assert.match(cookie, /^__Host-sallstudio_session=/);
  assert.deepEqual(await verified.json(), { email, can_manage_access: true });

  const logout = await worker.dispatchFetch(origin + "/api/admin/logout", {
    method: "POST",
    headers: { Origin: origin, Cookie: cookie.split(";")[0], "Sec-Fetch-Site": "same-origin" },
  });
  assert.equal(logout.status, 200);
  assert.equal(logout.headers.get("clear-site-data"), '"cache"');

  await db.prepare("UPDATE admin_login_limits SET window = unixepoch() / 300 - 1 WHERE scope = ?").bind(account).run();
  assert.equal((await login()).status, 200);
});
