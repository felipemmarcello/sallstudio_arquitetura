export const defaultSiteOrigin = "https://arquitetura.sallstudio.workers.dev";

export const isLocalPreview =
  typeof window !== "undefined" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
