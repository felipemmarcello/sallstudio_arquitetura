import { siteImageFields, type SiteImageKind, type SiteSettings } from "./types";

export const settingsTabs = {
  identidade: { label: "Identidade", fields: ["favicon_id", "project_card_logo_id",
    "project_card_logo_size", "project_card_logo_position_x", "project_card_logo_position_y",
    "footer_logo_id", "footer_logo_visible", "footer_logo_size", "footer_logo_position_x", "footer_logo_position_y"],
    images: ["favicon", "project_card_logo", "footer_logo"] },
  "ficha-tecnica": { label: "Ficha técnica", fields: ["category_technical_fields"], images: [] },
  arquitetos: { label: "Arquitetos", fields: ["guilherme_portrait_id", "anna_portrait_id"],
    images: ["portrait_guilherme", "portrait_anna"] },
  contatos: { label: "Contatos", fields: ["whatsapp", "instagram", "email", "facebook", "facebook_name"], images: [] },
} as const;
export type SettingsTab = keyof typeof settingsTabs;
export const settingsTabIds = Object.keys(settingsTabs) as SettingsTab[];
export type EditableSettings = Pick<SiteSettings, (typeof settingsTabs)[SettingsTab]["fields"][number]>;

export function settingsTabForField(field: keyof SiteSettings): SettingsTab {
  const tab = settingsTabIds.find((key) => (settingsTabs[key].fields as readonly string[]).includes(field));
  if (!tab) throw new Error("Campo inválido para os dados do site.");
  return tab;
}
export function settingsTabForImage(kind: SiteImageKind) {
  return settingsTabForField(siteImageFields[kind]);
}
export function mergeSettingsTab(saved: SiteSettings, draft: SiteSettings, tab: SettingsTab): SiteSettings {
  return { ...saved, ...Object.fromEntries(settingsTabs[tab].fields.map((field) => [field, draft[field]])) };
}
export function editableSettings(settings: SiteSettings): EditableSettings {
  return Object.fromEntries(settingsTabIds.flatMap((tab) => settingsTabs[tab].fields.map((key) => [key, settings[key]]))) as EditableSettings;
}
