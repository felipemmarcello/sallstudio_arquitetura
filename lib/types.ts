import { siteCopy } from "./site-copy";
import {
  cloneCategoryTechnicalFields,
  type CategoryTechnicalFieldsMap,
  type TechnicalFieldEntry,
} from "./technical-fields";
export {
  MAX_CHOICE_OPTIONS,
  MAX_TECHNICAL_FIELDS_PER_CATEGORY,
  cloneCategoryTechnicalFields,
  defaultCategoryTechnicalFields,
  findTechnicalFieldEntryIndex,
  getCategoryTechnicalFields,
  getChoiceOptions,
  normalizeCategoryTechnicalField,
  normalizeFieldLabel,
  normalizeProjectTechnicalFieldsForCategory,
  resolveChoiceLabel,
  resolveProjectTechnicalFactGroups,
  resolveProjectTechnicalFacts,
  validateCategoryTechnicalFieldsList,
  type BuiltinTechnicalField,
  type CategoryTechnicalField,
  type CategoryTechnicalFieldsMap,
  type ProjectTechnicalFact,
  type ProjectTechnicalFactGroups,
  type TechnicalFieldEntry,
  type TechnicalFieldKind,
} from "./technical-fields";

export const categories = {
  casas: "Casa",
  apartamentos: "Apartamento",
  comerciais: "Comercial",
  paisagismo: "Paisagismo",
} as const;
export type Category = keyof typeof categories;
export type MediaSource = {
  src: string;
  srcSet?: string;
  width: number;
  height: number;
};

export const categoryIds = Object.keys(categories) as Category[];

export type Project = {
  id: string;
  title: string;
  slug: string;
  category: Category;
  description: string;
  location: string;
  year: number | null;
  area: string;
  architects: string;
  photography: string;
  technical_fields: TechnicalFieldEntry[];
  published: boolean;
  sort_order: number;
  cover_id: string | null;
  cover?: MediaSource;
  slideshow_image_ids?: string[] | null;
  created_at: string;
  updated_at: string;
};
export type ProjectDetail = Project & { images: Media[] };
export type AdminProject = Project & { version: number };
export type AdminProjectSummary = AdminProject & { view_count: number };
const mediaKinds = [
  "project",
  "project_card_logo",
  "footer_logo",
  "favicon",
  "portrait_guilherme",
  "portrait_anna",
] as const;
export type SiteImageKind = Exclude<(typeof mediaKinds)[number], "project">;
export const siteImageFields = {
  project_card_logo: "project_card_logo_id",
  footer_logo: "footer_logo_id",
  favicon: "favicon_id",
  portrait_guilherme: "guilherme_portrait_id",
  portrait_anna: "anna_portrait_id",
} as const;
export const architects = [
  {
    name: "Guilherme Marcello",
    nameKey: "guilherme_name",
    role: "Arquiteto e Sócio-fundador",
    kind: "portrait_guilherme",
  },
  {
    name: "Anna Beatriz",
    nameKey: "anna_name",
    role: "Arquiteta e Sócia-fundadora",
    kind: "portrait_anna",
  },
] as const;
export type Media = {
  id: string;
  project_id: string | null;
  kind: (typeof mediaKinds)[number];
  alt?: string;
  sort_order: number;
  width: number;
  height: number;
  source?: MediaSource;
};
export type SiteSettings = {
  show_project_descriptions: boolean;
  id: number;
  site_name: string;
  hero_title: string;
  hero_description: string;
  intro_title: string;
  intro_text: string;
  about_text: string;
  guilherme_name: string;
  anna_name: string;
  instagram: string;
  email: string;
  facebook: string;
  facebook_name: string;
  whatsapp: string;
  project_card_logo_id: string | null;
  project_card_logo_size: number;
  project_card_logo_position_x: number;
  project_card_logo_position_y: number;
  footer_logo_id: string | null;
  footer_logo_visible: boolean;
  footer_logo_size: number;
  footer_logo_position_x: number;
  footer_logo_position_y: number;
  favicon_id: string | null;
  guilherme_portrait_id: string | null;
  anna_portrait_id: string | null;
  category_technical_fields: CategoryTechnicalFieldsMap;
};
export type ProjectSlide = {
  id: string;
  src: string;
  source?: MediaSource;
  alt: string;
  title: string;
  href: string;
};
export const defaultSettings: SiteSettings = {
  show_project_descriptions: true,
  id: 1,
  ...siteCopy,
  instagram: "",
  email: "",
  facebook: "",
  facebook_name: "",
  whatsapp: "",
  project_card_logo_id: null,
  project_card_logo_size: 110,
  project_card_logo_position_x: 50,
  project_card_logo_position_y: 50,
  footer_logo_id: null,
  footer_logo_visible: true,
  footer_logo_size: 100,
  footer_logo_position_x: 50,
  footer_logo_position_y: 50,
  favicon_id: null,
  guilherme_portrait_id: null,
  anna_portrait_id: null,
  category_technical_fields: cloneCategoryTechnicalFields(),
};
export function mediaUrl(id: string) {
  return "media:" + id;
}
export function faviconUrl(settings: SiteSettings) {
  return settings.favicon_id ? "/api/media/" + settings.favicon_id + "/original" : "/favicon.svg";
}
