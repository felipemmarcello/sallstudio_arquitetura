function encodeBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function createPasswordSalt() {
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(24)));
}

/** @param {string} password */
export function validPassword(password, minLength = 15) {
  return [...password].length >= minLength && Boolean(password.trim()) && password.length <= 512;
}

/**
 * @param {string} password
 * @param {string} salt
 */
export async function derivePasswordKey(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: encoder.encode(salt), iterations: 600_000, hash: "SHA-256",
  }, key, 256);
  return encodeBase64Url(new Uint8Array(bits));
}
