import type { Project } from "./types";

export function sortRecentProjects<T extends Pick<Project, "year" | "created_at">>(projects: T[]): T[] {
  return [...projects].sort((a, b) =>
    (b.year ?? 0) - (a.year ?? 0) || b.created_at.localeCompare(a.created_at),
  );
}
