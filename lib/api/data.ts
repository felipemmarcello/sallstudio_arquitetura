import { api, ApiError } from "./http";
import { cloneCategoryTechnicalFields, defaultSettings, mediaUrl, type Media, type Project, type ProjectSlide } from "../types";
import type { EditableSettings } from "../settings-tabs";
import { isLocalPreview } from "../site-mode";

const descriptionKey = "sall:show-project-descriptions";

export async function saveProjectDescriptions(visible: boolean) {
  if (isLocalPreview) {
    localStorage.setItem(descriptionKey, String(visible));
  } else {
    await api("/admin/settings/projetos", "PATCH", { show_project_descriptions: visible });
  }
  invalidateSettingsCache();
}

let cachedSettings: Promise<typeof defaultSettings> | undefined;
const subscribers = new Set<() => void>();
let interval: number | undefined;
let revision: number | undefined;
let checking = false;

export function invalidateSettingsCache() {
  cachedSettings = undefined;
}

if (typeof window !== "undefined") {
  window.addEventListener("sall:refresh", invalidateSettingsCache);
}

export function getSettings() {
  if (!cachedSettings) {
    const entry = api<EditableSettings & { show_project_descriptions?: boolean }>("/settings")
      .then((values) => {
        const settings = {
          ...defaultSettings,
          ...values,
          category_technical_fields: cloneCategoryTechnicalFields(values.category_technical_fields),
        };
        if (isLocalPreview) {
          try {
            const local = localStorage.getItem(descriptionKey);
            if (local !== null) settings.show_project_descriptions = local === "true";
          } catch { /* Keep the site preference when browser storage is unavailable. */ }
        }
        return settings;
      })
      .catch((error) => {
        if (cachedSettings === entry) cachedSettings = undefined;
        throw error;
      });
    cachedSettings = entry;
  }
  return cachedSettings;
}
async function checkRevision() {
  if (document.hidden || checking) return;
  if (/^\/admin(?:\/|$)/.test(window.location.pathname)) return;
  checking = true;
  try {
    const next = await api<{ revision: number }>("/revision");
    if (revision !== undefined && next.revision !== revision) {
      invalidateSettingsCache();
      subscribers.forEach((listener) => listener());
      window.dispatchEvent(new Event("sall:media-refresh"));
    }
    revision = next.revision;
  } catch {
    // Retain the most recently loaded page and retry on the next tick.
  } finally { checking = false; }
}
export function subscribeSettings(refresh: () => void, skipInitial = false) {
  subscribers.add(refresh);
  if (!skipInitial) refresh();
  if (interval === undefined) {
    interval = window.setInterval(checkRevision, 15000);
    window.addEventListener("focus", checkRevision);
    document.addEventListener("visibilitychange", checkRevision);
    void checkRevision();
  }
  return () => {
    subscribers.delete(refresh);
    if (subscribers.size) return;
    clearInterval(interval);
    interval = undefined;
    window.removeEventListener("focus", checkRevision);
    document.removeEventListener("visibilitychange", checkRevision);
  };
}

export function getProjects(category?: string) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  const query = params.toString();
  return api<Project[]>(query ? "/projects?" + query : "/projects");
}
export async function getProject(slug: string) {
  try { return await api<Project & { images?: Media[] }>("/projects/" + encodeURIComponent(slug)); }
  catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
}
export function recordProjectView(id: string) {
  // Keep the gallery independent of analytics, even on a quick navigation away.
  void fetch("/api/projects/" + encodeURIComponent(id) + "/views", {
    method: "POST", keepalive: true, credentials: "omit",
  }).catch(() => {});
}
export function getMedia(projectId: string) {
  return api<Media[]>("/galleries/" + projectId);
}
export async function getProjectSlides() {
  const slides = await api<Omit<ProjectSlide, "src">[]>("/slides");
  const shuffle = <T,>(items: T[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const projects = new Map<string, ProjectSlide[]>();
  for (const slide of slides) {
    const images = projects.get(slide.href) ?? [];
    images.push({ ...slide, src: mediaUrl(slide.id) });
    projects.set(slide.href, images);
  }
  const groups = Array.from(projects.values(), (images) => shuffle(images));
  const result: ProjectSlide[] = [];
  while (groups.length) {
    shuffle(groups);
    for (let i = groups.length - 1; i >= 0; i--) {
      result.push(groups[i].pop()!);
      if (!groups[i].length) groups.splice(i, 1);
    }
  }
  return result;
}

