import { api, ApiError } from "./http";
import { cloneCategoryTechnicalFields, defaultSettings, type AdminProject, type AdminProjectSummary, type ProjectDetail } from "../types";
import type { EditableSettings } from "../settings-tabs";
import type { projectSchema } from "../validation";
import type { z } from "zod";

type ProjectInput = z.infer<typeof projectSchema>;
type Cleanup = { cleanupPending: boolean };

export const listAdminProjects = () => api<AdminProjectSummary[]>("/admin/projects");
export const clearProjectViews = (id: string, period: string) =>
  api<{ view_count: number; cleared: boolean }>("/admin/projects/" + id + "/views", "DELETE", { period });
export async function readAdminProject(id: string) {
  try { return await api<AdminProject & ProjectDetail>("/admin/projects/" + id); }
  catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
}
export const readAdminSettings = async () => {
  const values = await api<Partial<EditableSettings>>("/admin/settings");
  return {
    ...defaultSettings,
    ...values,
    category_technical_fields: cloneCategoryTechnicalFields(values.category_technical_fields),
  };
};
export const createWebProject = (id: string, fields: ProjectInput) =>
  api<AdminProject>("/admin/projects/" + id, "PUT", fields);
export const saveWebProject = (id: string, edit: {
  version: number;
  fields: ProjectInput;
  gallery: string[];
  published: boolean;
}) => api<AdminProject>("/admin/projects/" + id, "PATCH", edit);
export const deleteWebProject = (id: string) => api<Cleanup>("/admin/projects/" + id, "DELETE");
export const deleteWebMedia = (id: string) => api<Cleanup>("/admin/media/" + id, "DELETE");

