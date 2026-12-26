import assert from "node:assert/strict";
import { test } from "node:test";
import { createPasswordSalt, derivePasswordKey } from "../lib/auth-password.mjs";
import {
  createRememberedLoginStore,
  REMEMBER_DAYS,
  REMEMBER_DURATION_MS,
} from "../lib/remembered-login.mjs";

function createMemoryEnvironment(initialTime = Date.UTC(2026, 11, 15, 12, 0, 0)) {
  const entries = new Map();
  let currentTime = initialTime;
  /** @type {CryptoKey | null} */
  let storedKey = null;

  const storage = {
    getItem(key) {
      return entries.has(key) ? entries.get(key) : null;
    },
    setItem(key, value) {
      entries.set(key, String(value));
    },
    removeItem(key) {
      entries.delete(key);
    },
  };

  const keyStore = {
    async get() {
      return storedKey;
    },
    async set(key) {
      storedKey = key;
    },
    async remove() {
      storedKey = null;
    },
  };

  const store = createRememberedLoginStore({
    storage,
    keyStore,
    crypto: globalThis.crypto,
    now: () => currentTime,
  });

  return {
    store,
    entries,
    getStoredKey: () => storedKey,
    clearStoredKeyOnly: () => {
      storedKey = null;
    },
    advanceMs: (ms) => {
      currentTime += ms;
    },
  };
}

test("salva login com senha criptografada em AES-GCM não exportável e recupera dentro de 15 dias", async () => {
  assert.equal(REMEMBER_DAYS, 15);
  assert.equal(REMEMBER_DURATION_MS, 15 * 24 * 60 * 60 * 1000);

  const env = createMemoryEnvironment();
  const salt = createPasswordSalt();
  const passwordKey = await derivePasswordKey("Senha-secreta-de-teste-15-dias", salt);

  const saved = await env.store.save({ email: "  Admin@SallStudio.com.br ", passwordKey });
  assert.ok(saved);
  assert.equal(saved.email, "admin@sallstudio.com.br");
  assert.equal(saved.hasPassword, true);
  assert.equal(saved.expiresAt - saved.savedAt, REMEMBER_DURATION_MS);

  const key = env.getStoredKey();
  assert.ok(key);
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, "AES-GCM");

  const [rawRecord] = [...env.entries.values()];
  assert.ok(rawRecord);
  assert.equal(rawRecord.includes(passwordKey), false);
  assert.equal(rawRecord.includes("Senha-secreta-de-teste-15-dias"), false);

  env.advanceMs(REMEMBER_DURATION_MS - 1000);
  const loaded = await env.store.load();
  assert.deepEqual(loaded, saved);
  assert.equal("passwordKey" in loaded, false);

  assert.equal(await env.store.decryptPasswordKey("ADMIN@sallstudio.com.br"), passwordKey);
  assert.equal(await env.store.decryptPasswordKey("outro@sallstudio.com.br"), null);
});

test("expira e remove os dados salvos e a chave após 15 dias", async () => {
  const env = createMemoryEnvironment();
  const passwordKey = await derivePasswordKey("Outra-senha-valida-de-teste", createPasswordSalt());

  await env.store.save({ email: "admin@example.test", passwordKey });
  env.advanceMs(REMEMBER_DURATION_MS);

  assert.equal(await env.store.load(), null);
  assert.equal(env.entries.size, 0);
  assert.equal(env.getStoredKey(), null);

  await env.store.save({ email: "admin@example.test", passwordKey });
  env.advanceMs(REMEMBER_DURATION_MS + 1);
  assert.equal(await env.store.decryptPasswordKey("admin@example.test"), null);
  assert.equal(env.entries.size, 0);
  assert.equal(env.getStoredKey(), null);
});

test("rejeita adulteração de expiração, e-mail ou texto cifrado via AEAD", async () => {
  const env = createMemoryEnvironment();
  const passwordKey = await derivePasswordKey("Senha-protegida-contra-adulteracao", createPasswordSalt());

  await env.store.save({ email: "admin@example.test", passwordKey });
  const [storageKey, rawRecord] = [...env.entries.entries()][0];
  const parsed = JSON.parse(rawRecord);

  // Tenta estender expiresAt em +1 minuto sem alterar savedAt além de 15 dias.
  env.entries.set(storageKey, JSON.stringify({
    ...parsed,
    savedAt: parsed.savedAt + 60_000,
    expiresAt: parsed.expiresAt + 60_000,
  }));
  assert.equal(await env.store.decryptPasswordKey("admin@example.test"), null);
  assert.equal(env.entries.size, 0);
  assert.equal(env.getStoredKey(), null);

  // Tenta adulterar o texto cifrado.
  await env.store.save({ email: "admin@example.test", passwordKey });
  const [storageKey2, rawRecord2] = [...env.entries.entries()][0];
  const parsed2 = JSON.parse(rawRecord2);
  const tamperedCipher = (parsed2.ciphertext[0] === "A" ? "B" : "A") + parsed2.ciphertext.slice(1);
  env.entries.set(storageKey2, JSON.stringify({ ...parsed2, ciphertext: tamperedCipher }));
  assert.equal(await env.store.decryptPasswordKey("admin@example.test"), null);
  assert.equal(env.entries.size, 0);
});

test("limpa o registro se a chave sumir do armazenamento seguro", async () => {
  const env = createMemoryEnvironment();
  const passwordKey = await derivePasswordKey("Senha-sem-chave-no-indexeddb", createPasswordSalt());

  await env.store.save({ email: "admin@example.test", passwordKey });
  env.clearStoredKeyOnly();

  assert.equal(await env.store.load(), null);
  assert.equal(env.entries.size, 0);
});

test("suporta modo somente e-mail, limpeza manual e falha segura quando o keyStore falha", async () => {
  const env = createMemoryEnvironment();
  const savedEmailOnly = await env.store.save({ email: "local@example.test" });
  assert.ok(savedEmailOnly);
  assert.equal(savedEmailOnly.hasPassword, false);
  assert.equal(env.getStoredKey(), null);
  assert.deepEqual(await env.store.load(), savedEmailOnly);

  await env.store.clear();
  assert.equal(await env.store.load(), null);

  const failingEntries = new Map();
  const failingStore = createRememberedLoginStore({
    storage: {
      getItem: (key) => (failingEntries.has(key) ? failingEntries.get(key) : null),
      setItem: (key, value) => failingEntries.set(key, String(value)),
      removeItem: (key) => failingEntries.delete(key),
    },
    keyStore: {
      async get() {
        throw new Error("blocked");
      },
      async set() {
        throw new Error("blocked");
      },
      async remove() {},
    },
    crypto: globalThis.crypto,
  });

  const passwordKey = await derivePasswordKey("Senha-com-indexeddb-bloqueado", createPasswordSalt());
  assert.equal(await failingStore.save({ email: "admin@example.test", passwordKey }), null);
  assert.equal(failingEntries.size, 0);
});
