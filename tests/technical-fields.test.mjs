import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_CHOICE_OPTIONS,
  cloneCategoryTechnicalFields,
  defaultCategoryTechnicalFields,
  getChoiceOptions,
  normalizeProjectTechnicalFieldsForCategory,
  resolveChoiceLabel,
  resolveProjectTechnicalFacts,
  validateCategoryTechnicalFieldsList,
} from "../lib/technical-fields.ts";

test("padrões iniciais preservam os campos atuais de cada categoria", () => {
  assert.deepEqual(
    defaultCategoryTechnicalFields.casas.map((f) => [f.id, f.kind, f.label, f.options]),
    [
      ["architects", "fixed", "Arquitetura", undefined],
      ["interiores", "fixed", "Interiores", undefined],
      ["paisagismo", "fixed", "Paisagismo", undefined],
      ["location", "fixed", "Localização", undefined],
      ["year", "fixed", "Ano", undefined],
    ],
  );
  assert.deepEqual(
    defaultCategoryTechnicalFields.apartamentos.map((f) => f.label),
    ["Arquitetura", "Interiores", "Localização", "Ano"],
  );
  assert.deepEqual(
    defaultCategoryTechnicalFields.comerciais.map((f) => [f.kind, f.label, f.options]),
    [
      ["fixed", "Arquitetura", undefined],
      ["choice", "Interiores", ["Interiores", "Paisagismo"]],
      ["fixed", "Localização", undefined],
      ["fixed", "Ano", undefined],
    ],
  );
  assert.deepEqual(
    defaultCategoryTechnicalFields.paisagismo.map((f) => f.label),
    ["Arquitetura", "Interiores", "Localização", "Ano"],
  );
});

test("compatibilidade com formato legado alternate_label e seleção com 3+ opções", () => {
  const legacyField = {
    id: "comercial_credito",
    kind: "choice",
    label: "Interiores",
    alternate_label: "Paisagismo",
  };
  assert.deepEqual(getChoiceOptions(legacyField), ["Interiores", "Paisagismo"]);
  assert.equal(resolveChoiceLabel(legacyField, "paisagismo"), "Paisagismo");

  const multiOptionField = {
    id: "credito",
    kind: "choice",
    label: "Interiores",
    options: ["Interiores", "Paisagismo", "Iluminação", "Consultoria"],
  };
  assert.equal(resolveChoiceLabel(multiOptionField, "iluminação"), "Iluminação");
  assert.equal(resolveChoiceLabel(multiOptionField, "Consultoria"), "Consultoria");
  assert.equal(resolveChoiceLabel(multiOptionField, "Inexistente"), "Interiores");
});

test("resolveProjectTechnicalFacts respeita ordem customizada, escolhas múltiplas e legado de paisagismo", () => {
  const paisagismoLegacy = {
    category: "paisagismo",
    architects: "Sall Studio",
    location: "Sorocaba",
    year: 2025,
    technical_fields: [{ label: "Paisagismo", value: "Equipe Verde" }],
  };
  assert.deepEqual(resolveProjectTechnicalFacts(paisagismoLegacy), [
    { label: "Arquitetura", value: "Sall Studio" },
    { label: "Interiores", value: "Equipe Verde" },
    { label: "Localização", value: "Sorocaba" },
    { label: "Ano", value: "2025" },
  ]);

  const customCasas = [
    { id: "year", builtin: "year", kind: "fixed", label: "Ano de entrega" },
    {
      id: "iluminacao",
      kind: "choice",
      label: "Iluminação",
      options: ["Iluminação", "Luminotécnica", "Automação"],
    },
    { id: "architects", builtin: "architects", kind: "fixed", label: "Projeto arquitetônico" },
  ];
  const casa = {
    category: "casas",
    architects: "Sall Studio",
    location: "Campinas",
    year: 2026,
    technical_fields: [
      { field_id: "iluminacao", label: "Automação", value: "Casa Smart" },
      { label: "Extra legado", value: "Valor" },
    ],
  };
  assert.deepEqual(resolveProjectTechnicalFacts(casa, customCasas), [
    { label: "Ano de entrega", value: "2026" },
    { label: "Automação", value: "Casa Smart" },
    { label: "Projeto arquitetônico", value: "Sall Studio" },
    { label: "Extra legado", value: "Valor" },
  ]);
});

test("normalizeProjectTechnicalFieldsForCategory limpa builtins removidos e aplica escolhas de 3+ opções", () => {
  const customFields = [
    { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
    {
      id: "credito",
      kind: "choice",
      label: "Interiores",
      options: ["Interiores", "Paisagismo", "Consultoria"],
    },
  ];
  const result = normalizeProjectTechnicalFieldsForCategory(
    {
      category: "comerciais",
      architects: "Sall Studio",
      location: "São Paulo",
      year: 2026,
      technical_fields: [
        { field_id: "credito", label: "Interiores", value: "  Anna  " },
        { label: "Obsoleto", value: "Remover" },
      ],
    },
    customFields,
    { credito: "Consultoria" },
  );
  assert.deepEqual(result, {
    architects: "Sall Studio",
    location: "",
    year: null,
    technical_fields: [{ field_id: "credito", label: "Consultoria", value: "Anna" }],
  });
});

test("validateCategoryTechnicalFieldsList valida 2+ opções e rejeita configurações inválidas", () => {
  const valid = cloneCategoryTechnicalFields();
  assert.equal(validateCategoryTechnicalFieldsList(valid.casas), null);
  assert.equal(validateCategoryTechnicalFieldsList(valid.comerciais), null);

  valid.comerciais[1] = {
    id: "comercial_credito",
    kind: "choice",
    label: "Interiores",
    options: ["Interiores", "Paisagismo", "Iluminação", "Consultoria"],
  };
  assert.equal(validateCategoryTechnicalFieldsList(valid.comerciais), null);

  const duplicateLabel = cloneCategoryTechnicalFields();
  duplicateLabel.casas.push({ id: "dup", kind: "fixed", label: "interiores" });
  assert.match(validateCategoryTechnicalFieldsList(duplicateLabel.casas) ?? "", /repetido/);

  const duplicateInChoice = cloneCategoryTechnicalFields();
  duplicateInChoice.comerciais[1] = {
    id: "comercial_credito",
    kind: "choice",
    label: "Interiores",
    options: ["Interiores", "Paisagismo", "interiores"],
  };
  assert.match(validateCategoryTechnicalFieldsList(duplicateInChoice.comerciais) ?? "", /diferentes/);

  const choiceWithBlankOption = cloneCategoryTechnicalFields();
  choiceWithBlankOption.comerciais[1] = {
    id: "comercial_credito",
    kind: "choice",
    label: "Interiores",
    options: ["Interiores", "Paisagismo", "   "],
  };
  assert.match(validateCategoryTechnicalFieldsList(choiceWithBlankOption.comerciais) ?? "", /Preencha todas as opções/);

  const choiceWithOneOption = cloneCategoryTechnicalFields();
  choiceWithOneOption.comerciais[1] = {
    id: "comercial_credito",
    kind: "choice",
    label: "Interiores",
    options: ["Interiores"],
  };
  assert.match(validateCategoryTechnicalFieldsList(choiceWithOneOption.comerciais) ?? "", /pelo menos 2 opções/);

  const choiceTooManyOptions = cloneCategoryTechnicalFields();
  choiceTooManyOptions.comerciais[1] = {
    id: "comercial_credito",
    kind: "choice",
    label: "Op 1",
    options: Array.from({ length: MAX_CHOICE_OPTIONS + 1 }, (_, idx) => `Op ${idx + 1}`),
  };
  assert.match(validateCategoryTechnicalFieldsList(choiceTooManyOptions.comerciais) ?? "", /no máximo/);

  const choiceOnYear = cloneCategoryTechnicalFields();
  choiceOnYear.apartamentos[3] = {
    id: "year",
    builtin: "year",
    kind: "choice",
    label: "Ano",
    options: ["Ano", "Período"],
  };
  assert.match(validateCategoryTechnicalFieldsList(choiceOnYear.apartamentos) ?? "", /seleção entre opções/);
});
