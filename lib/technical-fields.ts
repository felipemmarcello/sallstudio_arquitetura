import type { Category, Project } from "./types";

export type TechnicalFieldEntry = {
  field_id?: string;
  label: string;
  value: string;
};

export type TechnicalFieldKind = "fixed" | "choice";
export type BuiltinTechnicalField = "architects" | "location" | "year";

export const MAX_TECHNICAL_FIELDS_PER_CATEGORY = 30;
export const MAX_CHOICE_OPTIONS = 20;

export type CategoryTechnicalField = {
  id: string;
  builtin?: BuiltinTechnicalField;
  kind: TechnicalFieldKind;
  label: string;
  options?: string[];
  /** @deprecated Mantido apenas para compatibilidade de leitura com registros antigos. */
  alternate_label?: string;
};

export type CategoryTechnicalFieldsMap = Record<Category, CategoryTechnicalField[]>;

export const technicalFieldCategoryIds: readonly Category[] = [
  "casas",
  "apartamentos",
  "comerciais",
  "paisagismo",
];

export const defaultCategoryTechnicalFields: CategoryTechnicalFieldsMap = {
  casas: [
    { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
    { id: "interiores", kind: "fixed", label: "Interiores" },
    { id: "paisagismo", kind: "fixed", label: "Paisagismo" },
    { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
    { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
  ],
  apartamentos: [
    { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
    { id: "interiores", kind: "fixed", label: "Interiores" },
    { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
    { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
  ],
  comerciais: [
    { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
    {
      id: "comercial_credito",
      kind: "choice",
      label: "Interiores",
      options: ["Interiores", "Paisagismo"],
    },
    { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
    { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
  ],
  paisagismo: [
    { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
    { id: "interiores", kind: "fixed", label: "Interiores" },
    { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
    { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
  ],
};

export function getChoiceOptions(field: CategoryTechnicalField): string[] {
  if (field.kind !== "choice") return [field.label];
  if (Array.isArray(field.options) && field.options.length > 0) {
    return field.options;
  }
  if (field.alternate_label !== undefined) {
    return [field.label, field.alternate_label];
  }
  return [field.label];
}

export function normalizeCategoryTechnicalField(
  field: CategoryTechnicalField,
): CategoryTechnicalField {
  if (field.kind === "choice") {
    const rawOptions = getChoiceOptions(field);
    const options = rawOptions.length >= 2 ? [...rawOptions] : [rawOptions[0] ?? field.label, ""];
    return {
      id: field.id,
      kind: "choice",
      label: options[0] ?? field.label,
      options,
    };
  }
  return {
    id: field.id,
    ...(field.builtin ? { builtin: field.builtin } : {}),
    kind: "fixed",
    label: field.label,
  };
}

export function cloneCategoryTechnicalFields(
  source?: Partial<CategoryTechnicalFieldsMap> | null,
): CategoryTechnicalFieldsMap {
  return Object.fromEntries(
    technicalFieldCategoryIds.map((category) => [
      category,
      (source?.[category] ?? defaultCategoryTechnicalFields[category]).map(
        normalizeCategoryTechnicalField,
      ),
    ]),
  ) as CategoryTechnicalFieldsMap;
}

export function getCategoryTechnicalFields(
  map: Partial<CategoryTechnicalFieldsMap> | null | undefined,
  category: Category,
): CategoryTechnicalField[] {
  return map?.[category] ?? defaultCategoryTechnicalFields[category];
}

export function normalizeFieldLabel(label: string) {
  return label.trim().toLocaleLowerCase("pt-BR");
}

export function resolveChoiceLabel(field: CategoryTechnicalField, currentLabel?: string) {
  if (field.kind !== "choice") return field.label;
  const options = getChoiceOptions(field);
  if (currentLabel) {
    const normalizedCurrent = normalizeFieldLabel(currentLabel);
    const matched = options.find((option) => normalizeFieldLabel(option) === normalizedCurrent);
    if (matched) return matched;
  }
  return options[0] ?? field.label;
}

export function findTechnicalFieldEntryIndex(
  technicalFields: TechnicalFieldEntry[],
  definition: CategoryTechnicalField,
  category: Category,
  consumed?: Set<number>,
): number {
  const byId = technicalFields.findIndex(
    (entry, index) => !consumed?.has(index) && entry.field_id === definition.id,
  );
  if (byId !== -1) return byId;

  const candidateLabels = new Set(
    (definition.kind === "choice" ? getChoiceOptions(definition) : [definition.label]).map(
      normalizeFieldLabel,
    ),
  );

  return technicalFields.findIndex((entry, index) => {
    if (consumed?.has(index)) return false;
    const label = normalizeFieldLabel(entry.label);
    if (candidateLabels.has(label)) return true;
    if (category === "paisagismo" && definition.id === "interiores" && label === "paisagismo") {
      return true;
    }
    return false;
  });
}

export type ProjectTechnicalFact = {
  label: string;
  value: string;
};

export type ProjectTechnicalFactGroups = {
  primary: ProjectTechnicalFact[];
  bottom: ProjectTechnicalFact[];
};

function normalizeComparableLabel(label: string) {
  return normalizeFieldLabel(label)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function resolveProjectTechnicalFactGroups(
  project: Pick<Project, "category" | "architects" | "location" | "year" | "technical_fields">,
  categoryFields?: CategoryTechnicalField[],
): ProjectTechnicalFactGroups {
  const definitions = categoryFields ?? defaultCategoryTechnicalFields[project.category];
  const consumed = new Set<number>();
  const primary: ProjectTechnicalFact[] = [];
  const yearFacts: ProjectTechnicalFact[] = [];
  const locationFacts: ProjectTechnicalFact[] = [];

  const pushNonBuiltinFact = (fact: ProjectTechnicalFact) => {
    const normalized = normalizeComparableLabel(fact.label);
    if (normalized === "ano") {
      yearFacts.push(fact);
    } else if (normalized === "localizacao") {
      locationFacts.push(fact);
    } else {
      primary.push(fact);
    }
  };

  for (const def of definitions) {
    if (def.builtin === "architects") {
      if (project.architects.trim()) primary.push({ label: def.label, value: project.architects });
      continue;
    }
    if (def.builtin === "location") {
      if (project.location.trim()) locationFacts.push({ label: def.label, value: project.location });
      continue;
    }
    if (def.builtin === "year") {
      if (project.year !== null && project.year !== undefined) {
        yearFacts.push({ label: def.label, value: String(project.year) });
      }
      continue;
    }
    const index = findTechnicalFieldEntryIndex(
      project.technical_fields,
      def,
      project.category,
      consumed,
    );
    if (index !== -1) {
      consumed.add(index);
      const entry = project.technical_fields[index];
      if (entry.value.trim()) {
        pushNonBuiltinFact({
          label: def.kind === "choice" ? resolveChoiceLabel(def, entry.label) : def.label,
          value: entry.value,
        });
      }
    }
  }

  project.technical_fields.forEach((entry, index) => {
    if (!consumed.has(index) && entry.label.trim() && entry.value.trim()) {
      pushNonBuiltinFact({ label: entry.label, value: entry.value });
    }
  });

  return {
    primary,
    bottom: [...yearFacts, ...locationFacts],
  };
}

export function resolveProjectTechnicalFacts(
  project: Pick<Project, "category" | "architects" | "location" | "year" | "technical_fields">,
  categoryFields?: CategoryTechnicalField[],
): ProjectTechnicalFact[] {
  const { primary, bottom } = resolveProjectTechnicalFactGroups(project, categoryFields);
  return [...primary, ...bottom];
}

export function normalizeProjectTechnicalFieldsForCategory(
  project: Pick<Project, "category" | "architects" | "location" | "year" | "technical_fields">,
  categoryFields: CategoryTechnicalField[],
  choiceSelections: Record<string, string> = {},
): {
  architects: string;
  location: string;
  year: number | null;
  technical_fields: TechnicalFieldEntry[];
} {
  const hasArchitects = categoryFields.some((field) => field.builtin === "architects");
  const hasLocation = categoryFields.some((field) => field.builtin === "location");
  const hasYear = categoryFields.some((field) => field.builtin === "year");

  const consumed = new Set<number>();
  const technical_fields: TechnicalFieldEntry[] = [];

  for (const def of categoryFields) {
    if (def.builtin) continue;
    const index = findTechnicalFieldEntryIndex(
      project.technical_fields,
      def,
      project.category,
      consumed,
    );
    if (index === -1) continue;
    consumed.add(index);
    const entry = project.technical_fields[index];
    const trimmedValue = entry.value.trim();
    if (!trimmedValue) continue;
    const label =
      def.kind === "choice"
        ? resolveChoiceLabel(def, choiceSelections[def.id] ?? entry.label)
        : def.label;
    technical_fields.push({
      field_id: def.id,
      label,
      value: trimmedValue,
    });
  }

  return {
    architects: hasArchitects ? project.architects : "",
    location: hasLocation ? project.location : "",
    year: hasYear ? project.year : null,
    technical_fields,
  };
}

export function validateCategoryTechnicalFieldsList(fields: CategoryTechnicalField[]): string | null {
  if (fields.length > MAX_TECHNICAL_FIELDS_PER_CATEGORY) {
    return `Cada categoria pode ter no máximo ${MAX_TECHNICAL_FIELDS_PER_CATEGORY} campos.`;
  }
  const seenIds = new Set<string>();
  const seenBuiltins = new Set<string>();
  const seenLabels = new Set<string>();

  for (const field of fields) {
    const id = field.id.trim();
    if (!id || id.length > 64 || !/^[A-Za-z0-9_-]+$/.test(id) || seenIds.has(id)) {
      return "Identificador de campo inválido ou duplicado.";
    }
    seenIds.add(id);

    if (field.builtin) {
      if (seenBuiltins.has(field.builtin)) {
        return "Campo padrão duplicado na categoria.";
      }
      seenBuiltins.add(field.builtin);
      if (field.kind !== "fixed") {
        return "Localização e Ano não podem usar seleção entre opções.";
      }
    }

    if (field.kind === "choice") {
      const options = getChoiceOptions(field).map((option) => option.trim());
      if (options.length < 2) {
        return "Informe pelo menos 2 opções para campos de seleção.";
      }
      if (options.length > MAX_CHOICE_OPTIONS) {
        return `Cada campo de seleção pode ter no máximo ${MAX_CHOICE_OPTIONS} opções.`;
      }
      const fieldDisplayName = options[0] || field.label.trim();
      const localSeen = new Set<string>();
      for (const option of options) {
        if (!option || option.length > 80) {
          return fieldDisplayName
            ? `Preencha todas as opções do campo "${fieldDisplayName}" (1 a 80 caracteres).`
            : "Preencha todas as opções do campo de seleção (1 a 80 caracteres).";
        }
        const normalized = normalizeFieldLabel(option);
        if (localSeen.has(normalized)) {
          return `As opções do campo "${fieldDisplayName || option}" devem ter nomes diferentes.`;
        }
        if (seenLabels.has(normalized)) {
          return `O nome "${option}" está repetido na mesma categoria.`;
        }
        localSeen.add(normalized);
        seenLabels.add(normalized);
      }
      continue;
    }

    const label = field.label.trim();
    if (!label || label.length > 80) {
      return "Informe um nome de 1 a 80 caracteres para cada campo.";
    }
    const primary = normalizeFieldLabel(label);
    if (seenLabels.has(primary)) {
      return `O nome "${label}" está repetido na mesma categoria.`;
    }
    seenLabels.add(primary);
  }
  return null;
}
