export const REMEMBER_DAYS = 15;
export const REMEMBER_DURATION_MS = REMEMBER_DAYS * 24 * 60 * 60 * 1000;

const STORAGE_KEY = "sallstudio:admin-remembered-login:v1";
const RECORD_VERSION = 1;
const DB_NAME = "sallstudio-admin-auth";
const DB_VERSION = 1;
const KEY_STORE = "keys";
const KEY_ID = "remembered-login";
const IV_BYTES = 12;
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * @typedef {object} RememberedLogin
 * @property {string} email
 * @property {boolean} hasPassword
 * @property {number} savedAt
 * @property {number} expiresAt
 */

/**
 * @typedef {object} KeyStore
 * @property {() => Promise<CryptoKey | null>} get
 * @property {(key: CryptoKey) => Promise<void>} set
 * @property {() => Promise<void>} remove
 */

/** @param {string} value */
export function normalizeRememberedEmail(value) {
  return value.trim().toLowerCase();
}

/** @param {Uint8Array} bytes */
function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** @param {unknown} value */
function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * @param {string} email
 * @param {number} expiresAt
 */
function buildAdditionalData(email, expiresAt) {
  return encoder.encode(`v${RECORD_VERSION}:${email}:${expiresAt}`);
}

function openKeyDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB indisponível."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha ao abrir IndexedDB."));
    request.onblocked = () => reject(new Error("IndexedDB bloqueado."));
  });
}

/**
 * @template T
 * @param {"readonly" | "readwrite"} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} run
 * @returns {Promise<T>}
 */
async function withKeyStore(mode, run) {
  const db = await openKeyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(KEY_STORE, mode);
      const store = tx.objectStore(KEY_STORE);
      const request = run(store);
      /** @type {T} */
      let result;
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => reject(request.error ?? new Error("Falha na operação de chave."));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error("Falha na transação de chave."));
      tx.onabort = () => reject(tx.error ?? new Error("Transação de chave cancelada."));
    });
  } finally {
    db.close();
  }
}

/** @type {KeyStore} */
const indexedDbKeyStore = {
  async get() {
    const key = await withKeyStore("readonly", (store) => store.get(KEY_ID));
    return key ?? null;
  },
  async set(key) {
    await withKeyStore("readwrite", (store) => store.put(key, KEY_ID));
  },
  async remove() {
    await withKeyStore("readwrite", (store) => store.delete(KEY_ID));
  },
};

function getBrowserStorage() {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {{
 *   storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
 *   keyStore?: KeyStore;
 *   crypto?: Crypto;
 *   now?: () => number;
 * }} [options]
 */
export function createRememberedLoginStore(options = {}) {
  const resolveStorage = () => (options.storage !== undefined ? options.storage : getBrowserStorage());
  const keyStore = options.keyStore ?? indexedDbKeyStore;
  const cryptoApi = options.crypto ?? globalThis.crypto;
  const now = options.now ?? (() => Date.now());

  async function clear() {
    try {
      resolveStorage()?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions.
    }
    try {
      await keyStore.remove();
    } catch {
      // Ignore IndexedDB restrictions.
    }
  }

  /** @returns {Promise<{ email: string; savedAt: number; expiresAt: number; iv?: string; ciphertext?: string } | null>} */
  async function readValidRecord() {
    const storage = resolveStorage();
    if (!storage) return null;
    let raw = null;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
    if (!raw) return null;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      await clear();
      return null;
    }

    const currentTime = now();
    const email = typeof parsed?.email === "string" ? normalizeRememberedEmail(parsed.email) : "";
    const savedAt = parsed?.savedAt;
    const expiresAt = parsed?.expiresAt;
    const validTimestamps =
      typeof savedAt === "number" &&
      typeof expiresAt === "number" &&
      Number.isFinite(savedAt) &&
      Number.isFinite(expiresAt) &&
      expiresAt > savedAt &&
      expiresAt - savedAt <= REMEMBER_DURATION_MS &&
      expiresAt > currentTime &&
      expiresAt <= currentTime + REMEMBER_DURATION_MS + CLOCK_SKEW_TOLERANCE_MS;

    const hasIv = typeof parsed?.iv === "string";
    const hasCiphertext = typeof parsed?.ciphertext === "string";
    const validCipherPair = hasIv === hasCiphertext;

    if (parsed?.v !== RECORD_VERSION || !email || !validTimestamps || !validCipherPair) {
      await clear();
      return null;
    }

    return hasIv
      ? { email, savedAt, expiresAt, iv: parsed.iv, ciphertext: parsed.ciphertext }
      : { email, savedAt, expiresAt };
  }

  /** @returns {Promise<RememberedLogin | null>} */
  async function load() {
    const record = await readValidRecord();
    if (!record) return null;
    if (!record.ciphertext) {
      return { email: record.email, hasPassword: false, savedAt: record.savedAt, expiresAt: record.expiresAt };
    }
    try {
      const key = await keyStore.get();
      if (!key) {
        await clear();
        return null;
      }
      return { email: record.email, hasPassword: true, savedAt: record.savedAt, expiresAt: record.expiresAt };
    } catch {
      await clear();
      return null;
    }
  }

  /**
   * @param {{ email: string; passwordKey?: string }} input
   * @returns {Promise<RememberedLogin | null>}
   */
  async function save({ email, passwordKey }) {
    const normalized = normalizeRememberedEmail(email);
    const storage = resolveStorage();
    if (!normalized || !storage) return null;

    const savedAt = now();
    const expiresAt = savedAt + REMEMBER_DURATION_MS;

    if (!passwordKey) {
      try {
        await keyStore.remove().catch(() => {});
        storage.setItem(STORAGE_KEY, JSON.stringify({ v: RECORD_VERSION, email: normalized, savedAt, expiresAt }));
        return { email: normalized, hasPassword: false, savedAt, expiresAt };
      } catch {
        await clear();
        return null;
      }
    }

    if (!cryptoApi?.subtle) return null;

    try {
      const key = await cryptoApi.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
      const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
      const encrypted = await cryptoApi.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: buildAdditionalData(normalized, expiresAt) },
        key,
        encoder.encode(passwordKey),
      );
      await keyStore.set(key);
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          v: RECORD_VERSION,
          email: normalized,
          iv: encodeBase64Url(iv),
          ciphertext: encodeBase64Url(new Uint8Array(encrypted)),
          savedAt,
          expiresAt,
        }),
      );
      return { email: normalized, hasPassword: true, savedAt, expiresAt };
    } catch {
      await clear();
      return null;
    }
  }

  /**
   * @param {string} email
   * @returns {Promise<string | null>}
   */
  async function decryptPasswordKey(email) {
    const normalized = normalizeRememberedEmail(email);
    const record = await readValidRecord();
    if (!record || !record.iv || !record.ciphertext) return null;
    if (record.email !== normalized) return null;
    if (!cryptoApi?.subtle) return null;

    const iv = decodeBase64Url(record.iv);
    const ciphertext = decodeBase64Url(record.ciphertext);
    if (!iv || iv.length !== IV_BYTES || !ciphertext) {
      await clear();
      return null;
    }

    try {
      const key = await keyStore.get();
      if (!key) {
        await clear();
        return null;
      }
      const decrypted = await cryptoApi.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: buildAdditionalData(record.email, record.expiresAt) },
        key,
        ciphertext,
      );
      const passwordKey = decoder.decode(decrypted);
      return passwordKey || null;
    } catch {
      await clear();
      return null;
    }
  }

  return { load, save, decryptPasswordKey, clear };
}

const defaultStore = createRememberedLoginStore();

export const loadRememberedLogin = () => defaultStore.load();
/** @param {{ email: string; passwordKey?: string }} input */
export const saveRememberedLogin = (input) => defaultStore.save(input);
/** @param {string} email */
export const decryptRememberedPasswordKey = (email) => defaultStore.decryptPasswordKey(email);
export const clearRememberedLogin = () => defaultStore.clear();
