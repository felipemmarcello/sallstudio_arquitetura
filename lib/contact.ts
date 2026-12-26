export const WHATSAPP_REGEX = /^(?:[1-9][0-9]{9,14})?$/;

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const FACEBOOK_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com"]);

function safeHttpsUrl(value: string, allowedHosts: Set<string>, maxLength = 500) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return "";
  try {
    const url = new URL(trimmed);
    if (
      url.protocol !== "https:" ||
      !allowedHosts.has(url.hostname.toLowerCase()) ||
      url.port ||
      url.username ||
      url.password
    ) {
      return "";
    }
    return url.href;
  } catch {
    return "";
  }
}

export function formatWhatsApp(value: string) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (!digits.startsWith("55") || digits.length <= 2) return "+" + digits;

  const area = digits.slice(2, 4);
  const number = digits.slice(4);
  if (!number) return "+55 (" + area;
  const prefixLength = number.startsWith("9") || number.length > 8 ? 5 : 4;
  const formattedNumber = number.slice(0, prefixLength)
    + (number.length > prefixLength ? "-" + number.slice(prefixLength) : "");
  return "+55 (" + area + ") " + formattedNumber;
}

export function whatsappUrl(number: string) {
  const value = number.trim();
  if (!value || !WHATSAPP_REGEX.test(value)) return "";
  return `https://wa.me/${value}`;
}

export function safeInstagramUrl(value: string) {
  return safeHttpsUrl(value, INSTAGRAM_HOSTS);
}

export function safeFacebookUrl(value: string) {
  return safeHttpsUrl(value, FACEBOOK_HOSTS);
}

export function safeEmail(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254) return "";
  const at = trimmed.indexOf("@");
  if (at <= 0 || at !== trimmed.lastIndexOf("@")) return "";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  if (local.length > 64 || !domain || !domain.includes(".")) return "";
  if (!/^[A-Za-z0-9.!#$%&'*+\-/=?^_`{|}~]+$/.test(local)) return "";
  const validDomain = domain.split(".").every(
    (label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      !label.startsWith("-") &&
      !label.endsWith("-") &&
      /^[A-Za-z0-9-]+$/.test(label),
  );
  return validDomain ? trimmed : "";
}

export function safeMailtoUrl(email: string, subject?: string) {
  const valid = safeEmail(email);
  if (!valid) return "";
  const at = valid.indexOf("@");
  const local = valid.slice(0, at);
  const domain = valid.slice(at + 1);
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : "";
  return `mailto:${encodeURIComponent(local)}@${domain}${query}`;
}
