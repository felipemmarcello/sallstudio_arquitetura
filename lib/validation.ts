import { z } from "zod";
import { WHATSAPP_REGEX, safeFacebookUrl, safeInstagramUrl } from "./contact";
import {
  MAX_CHOICE_OPTIONS,
  MAX_TECHNICAL_FIELDS_PER_CATEGORY,
  categories,
  validateCategoryTechnicalFieldsList,
  type Category,
} from "./types";
export const uuid = z.string().uuid();
const fieldIdSchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
// Older settings may store an unconfigured image as an empty string.
const siteImageId = z.preprocess(
  (value) => value === "" ? null : value,
  z.string().uuid("Referência de imagem inválida. Remova a imagem ou escolha outra.").nullable(),
);
const text = (max: number) => z.string().trim().max(max);

const categoryTechnicalFieldSchema = z
  .object({
    id: fieldIdSchema,
    builtin: z.enum(["architects", "location", "year"]).optional(),
    kind: z.enum(["fixed", "choice"]),
    label: text(80),
    options: z.array(text(80)).max(MAX_CHOICE_OPTIONS, `Cada campo de seleção pode ter no máximo ${MAX_CHOICE_OPTIONS} opções.`).optional(),
    alternate_label: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      text(80).optional(),
    ),
  })
  .strict()
  .transform((field) => {
    if (field.kind === "choice") {
      const options =
        field.options && field.options.length > 0
          ? field.options
          : field.alternate_label !== undefined
            ? [field.label, field.alternate_label]
            : [field.label];
      return {
        id: field.id,
        ...(field.builtin ? { builtin: field.builtin } : {}),
        kind: "choice" as const,
        label: options[0] ?? field.label,
        options,
      };
    }
    return {
      id: field.id,
      ...(field.builtin ? { builtin: field.builtin } : {}),
      kind: "fixed" as const,
      label: field.label,
    };
  });

const categoryTechnicalFieldsListSchema = z
  .array(categoryTechnicalFieldSchema)
  .max(
    MAX_TECHNICAL_FIELDS_PER_CATEGORY,
    `Cada categoria pode ter no máximo ${MAX_TECHNICAL_FIELDS_PER_CATEGORY} campos.`,
  )
  .superRefine((fields, ctx) => {
    const error = validateCategoryTechnicalFieldsList(fields);
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
  });

export const categoryTechnicalFieldsSchema = z
  .object({
    casas: categoryTechnicalFieldsListSchema,
    apartamentos: categoryTechnicalFieldsListSchema,
    comerciais: categoryTechnicalFieldsListSchema,
    paisagismo: categoryTechnicalFieldsListSchema,
  })
  .strict();

export const projectSchema = z
  .object({
    title: text(120).min(1, "Informe o nome do projeto."),
    category: z.enum(Object.keys(categories) as [Category, ...Category[]]),
    description: text(12000),
    location: text(180),
    year: z.number().int().min(1900).max(2200).nullable(),
    area: text(100),
    architects: text(400),
    photography: text(400),
    technical_fields: z
      .array(
        z.object({
          field_id: fieldIdSchema.optional(),
          label: text(80).min(1),
          value: text(500).min(1),
        }),
      )
      .max(30),
    cover_id: uuid.nullable(),
    slideshow_image_ids: z.array(uuid).max(400).optional(),
  })
  .strict();
export const settingsSchema = z
  .object({
    email: z.string().trim().max(254).refine((value) => !value || z.string().email().safeParse(value).success, "Informe um e-mail válido."),
    facebook_name: text(150),
    facebook: z.string().trim().max(500).refine((value) => !value || Boolean(safeFacebookUrl(value)), "Informe um endereço https do Facebook.").transform((value) => (value ? safeFacebookUrl(value) : "")),
    instagram: z
      .string()
      .trim()
      .max(500)
      .refine((value) => !value || Boolean(safeInstagramUrl(value)), "Informe um endereço https do Instagram.")
      .transform((value) => (value ? safeInstagramUrl(value) : "")),
    whatsapp: z
      .string()
      .regex(
        WHATSAPP_REGEX,
        "Use o número com código do país, somente dígitos.",
      ),
    project_card_logo_id: siteImageId,
    project_card_logo_size: z.number().int().min(40).max(200),
    project_card_logo_position_x: z.number().int().min(0).max(100),
    project_card_logo_position_y: z.number().int().min(0).max(100),
    footer_logo_id: siteImageId,
    footer_logo_visible: z.boolean(),
    footer_logo_size: z.number().int().min(10).max(200),
    footer_logo_position_x: z.number().int().min(0).max(100),
    footer_logo_position_y: z.number().int().min(0).max(100),
    favicon_id: siteImageId,
    guilherme_portrait_id: siteImageId,
    anna_portrait_id: siteImageId,
    category_technical_fields: categoryTechnicalFieldsSchema,
  })
  .strict();
export function canPublish(
  project: { title: string; cover_id: string | null },
  mediaIds: string[],
) {
  return (
    project.title.trim().length > 0 &&
    !!project.cover_id &&
    mediaIds.includes(project.cover_id)
  );
}
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
