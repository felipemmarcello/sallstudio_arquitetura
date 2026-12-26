import { api, ApiError } from "./http";
import { isLocalPreview } from "../site-mode";

export type ImageSource = {
  status: "loading" | "ready" | "error" | "unavailable";
  src?: string;
  srcSet?: string;
  width?: number;
  height?: number;
  alt?: string;
};
type Entry = {
  listeners: Set<(source: ImageSource) => void>;
  source: ImageSource;
  generation: number;
};
const entries = new Map<string, Entry>();

async function resolve(path: string, entry: Entry) {
  const generation = ++entry.generation;
  let source: ImageSource;
  try {
    const image = await api<Omit<ImageSource, "status">>(path);
    source = { status: "ready", ...image };
  } catch (error) {
    source = { status: error instanceof ApiError && error.status === 404 ? "unavailable" : "error" };
  }
  if (generation !== entry.generation) return;
  entry.source = source;
  entry.listeners.forEach((listener) => listener(source));
}
function refresh() {
  for (const [path, entry] of entries) void resolve(path, entry);
}
export function subscribeImage(id: string, listener: (source: ImageSource) => void) {
  const admin = !isLocalPreview && /^\/admin(?:\/|$)/.test(location.pathname);
  const path = (admin ? "/admin/media/" : "/media/") + encodeURIComponent(id);
  if (!entries.size) window.addEventListener("sall:media-refresh", refresh);
  let entry = entries.get(path);
  if (!entry) {
    entry = { listeners: new Set(), source: { status: "loading" }, generation: 0 };
    entries.set(path, entry);
    void resolve(path, entry);
  }
  const active = entry;
  active.listeners.add(listener);
  listener(active.source);
  return () => {
    active.listeners.delete(listener);
    if (active.listeners.size) return;
    active.generation++;
    entries.delete(path);
    if (!entries.size) window.removeEventListener("sall:media-refresh", refresh);
  };
}

