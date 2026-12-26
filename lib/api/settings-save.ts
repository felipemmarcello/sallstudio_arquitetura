import type { z } from "zod";
import { api, ApiError } from "./http";
import { invalidateSettingsCache } from "./data";
import { deleteWebMedia } from "./repository";
import { settingsSchema } from "../validation";
import { defaultSettings, siteImageFields, type SiteImageKind } from "../types";
import { uploadPreparedImage, type PreparedImage } from "../upload";
import { settingsTabs, settingsTabForImage, type EditableSettings, type SettingsTab } from "../settings-tabs";

export type SettingsSaveProgress = {
  stage: "saving" | "uploading" | "finishing";
  kind?: SiteImageKind;
  percent?: number;
};

export async function saveWebSettingsChanges(
  input: z.infer<typeof settingsSchema>,
  photos: Partial<Record<SiteImageKind, PreparedImage>>,
  onProgress: (progress: SettingsSaveProgress) => void,
  discardedPhotos: PreparedImage[],
  tab: SettingsTab,
) {
  const settings = settingsSchema.parse(input);
  onProgress({ stage: "saving" });
  for (const [kind, photo] of Object.entries(photos) as [SiteImageKind, PreparedImage][]) {
    if (photo.image.kind !== kind || photo.image.project_id !== null || settingsTabForImage(kind) !== tab)
      throw new Error("Carregue novamente a imagem selecionada.");
    await uploadPreparedImage(photo, (percent) => onProgress({ stage: "uploading", kind, percent }));
    settings[siteImageFields[kind]] = photo.image.id;
  }
  onProgress({ stage: "finishing" });
  const payload = Object.fromEntries(settingsTabs[tab].fields.map((key) => [key, settings[key]]));
  const result = await api<{
    settings: Partial<EditableSettings>;
    cleanupPending: boolean;
    affectedProjects?: number;
    updatedProjects?: number;
  }>(
    "/admin/settings/" + tab, "PATCH", payload,
  );
  invalidateSettingsCache();
  for (const photo of discardedPhotos) {
    try {
      result.cleanupPending = (await deleteWebMedia(photo.image.id)).cleanupPending || result.cleanupPending;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) result.cleanupPending = true;
    }
  }
  return {
    settings: { ...defaultSettings, ...settings, ...result.settings },
    cleanupPending: result.cleanupPending,
    affectedProjects: result.affectedProjects ?? 0,
    updatedProjects: result.updatedProjects ?? 0,
  };
}

