import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MAX_CHOICE_OPTIONS,
  MAX_TECHNICAL_FIELDS_PER_CATEGORY,
  categories,
  categoryIds,
  defaultCategoryTechnicalFields,
  getChoiceOptions,
  normalizeCategoryTechnicalField,
  type BuiltinTechnicalField,
  type Category,
  type CategoryTechnicalField,
  type CategoryTechnicalFieldsMap,
  type TechnicalFieldKind,
} from "@/lib/types";

const builtinTemplates: Record<BuiltinTechnicalField, CategoryTechnicalField> = {
  architects: { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
  location: { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
  year: { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
};

const builtinHints: Partial<Record<BuiltinTechnicalField, string>> = {
  location: "Também aparece nos cards do portfólio e na página inicial",
  year: "Também aparece nos cards e ordena os projetos recentes na página inicial",
};

interface TechnicalFieldsTabProps {
  fieldsMap: CategoryTechnicalFieldsMap;
  projectCounts?: Partial<Record<Category, number>>;
  busy: boolean;
  readOnly: boolean;
  hidden: boolean;
  onChange: (next: CategoryTechnicalFieldsMap) => void;
}

export function TechnicalFieldsTab({
  fieldsMap,
  projectCounts,
  busy,
  readOnly,
  hidden,
  onChange,
}: TechnicalFieldsTabProps) {
  const disabled = busy || readOnly;
  const [selectedCategory, setSelectedCategory] = useState<Category>("casas");
  const [pendingFocusKey, setPendingFocusKey] = useState<string | null>(null);
  const [reorderStatus, setReorderStatus] = useState("");
  const idPrefix = useId();
  const fieldInputs = useRef(new Map<string, HTMLInputElement>());

  const fields = fieldsMap[selectedCategory] ?? [];
  const projectCount = projectCounts?.[selectedCategory];

  useEffect(() => {
    if (!pendingFocusKey) return;
    const input = fieldInputs.current.get(pendingFocusKey);
    if (input) {
      input.focus();
      setPendingFocusKey(null);
    }
  }, [pendingFocusKey, fields]);

  function updateCategory(updater: (current: CategoryTechnicalField[]) => CategoryTechnicalField[]) {
    if (disabled) return;
    onChange({
      ...fieldsMap,
      [selectedCategory]: updater(fields),
    });
  }

  function updateField(
    id: string,
    updater: (field: CategoryTechnicalField) => CategoryTechnicalField,
  ) {
    updateCategory((current) => current.map((field) => (field.id === id ? updater(field) : field)));
  }

  function moveField(from: number, to: number) {
    if (disabled || to < 0 || to >= fields.length || from === to) return;
    const moved = fields[from];
    updateCategory((current) => {
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setReorderStatus(
      `Campo "${moved.label || from + 1}" movido para a posição ${to + 1} de ${fields.length}.`,
    );
  }

  function removeField(id: string) {
    updateCategory((current) => current.filter((field) => field.id !== id));
  }

  function addField(kind: TechnicalFieldKind) {
    if (disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY) return;
    const id = `campo_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const nextField: CategoryTechnicalField =
      kind === "choice"
        ? { id, kind: "choice", label: "", options: ["", ""] }
        : { id, kind: "fixed", label: "" };
    updateCategory((current) => [...current, nextField]);
    setPendingFocusKey(`${id}:0`);
  }

  function toggleChoice(field: CategoryTechnicalField, enabled: boolean) {
    if (field.builtin === "location" || field.builtin === "year") return;
    updateField(field.id, (current) => {
      if (enabled) {
        const existingOptions = getChoiceOptions(current);
        const options =
          existingOptions.length >= 2 ? [...existingOptions] : [current.label, ""];
        return {
          id: current.id,
          kind: "choice",
          label: options[0] ?? current.label,
          options,
        };
      }
      const primaryLabel = getChoiceOptions(current)[0] ?? current.label;
      const restoreArchitectsBuiltin =
        current.id === "architects" &&
        !fields.some((item) => item.id !== current.id && item.builtin === "architects");
      return {
        id: current.id,
        ...(current.builtin
          ? { builtin: current.builtin }
          : restoreArchitectsBuiltin
            ? { builtin: "architects" as const }
            : {}),
        kind: "fixed",
        label: primaryLabel,
      };
    });
    if (enabled) {
      setPendingFocusKey(`${field.id}:${field.label.trim() ? 1 : 0}`);
    }
  }

  function updateChoiceOption(fieldId: string, optionIndex: number, value: string) {
    updateField(fieldId, (current) => {
      const nextOptions = [...getChoiceOptions(current)];
      while (nextOptions.length < 2) nextOptions.push("");
      nextOptions[optionIndex] = value;
      return {
        id: current.id,
        kind: "choice",
        label: nextOptions[0] ?? "",
        options: nextOptions,
      };
    });
  }

  function addChoiceOption(fieldId: string) {
    const target = fields.find((field) => field.id === fieldId);
    if (!target || disabled) return;
    const currentOptions = getChoiceOptions(target);
    if (currentOptions.length >= MAX_CHOICE_OPTIONS) return;
    const nextOptions = [...currentOptions];
    while (nextOptions.length < 2) nextOptions.push("");
    const nextIndex = nextOptions.length;
    nextOptions.push("");
    updateField(fieldId, (current) => ({
      id: current.id,
      kind: "choice",
      label: nextOptions[0] ?? current.label,
      options: nextOptions,
    }));
    setPendingFocusKey(`${fieldId}:${nextIndex}`);
  }

  function removeChoiceOption(fieldId: string, optionIndex: number) {
    updateField(fieldId, (current) => {
      const currentOptions = getChoiceOptions(current);
      if (currentOptions.length <= 2) return current;
      const nextOptions = currentOptions.filter((_, idx) => idx !== optionIndex);
      return {
        id: current.id,
        kind: "choice",
        label: nextOptions[0] ?? "",
        options: nextOptions,
      };
    });
  }

  function restoreBuiltin(builtin: BuiltinTechnicalField) {
    if (disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY) return;
    const template = builtinTemplates[builtin];
    if (fields.some((field) => field.builtin === builtin || field.id === template.id)) return;
    updateCategory((current) => [...current, { ...template }]);
    setPendingFocusKey(`${template.id}:0`);
  }

  function restoreCategoryDefaults() {
    updateCategory(() =>
      defaultCategoryTechnicalFields[selectedCategory].map(normalizeCategoryTechnicalField),
    );
  }

  const isDefault =
    JSON.stringify(fields.map(normalizeCategoryTechnicalField)) ===
    JSON.stringify(
      defaultCategoryTechnicalFields[selectedCategory].map(normalizeCategoryTechnicalField),
    );
  const missingArchitects = !fields.some(
    (field) => field.builtin === "architects" || field.id === "architects",
  );
  const missingLocation = !fields.some((field) => field.builtin === "location");
  const missingYear = !fields.some((field) => field.builtin === "year");

  return (
    <section
      className="editor-section"
      role="tabpanel"
      id="settings-panel-ficha-tecnica"
      aria-labelledby="settings-tab-ficha-tecnica"
      hidden={hidden}
    >
      <h2>Ficha técnica por categoria</h2>

      <div className="technical-category-list" role="group" aria-label="Categoria de projetos">
        {categoryIds.map((category) => {
          const count = projectCounts?.[category];
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              className="technical-category-button"
              aria-pressed={active}
              disabled={busy}
              onClick={() => setSelectedCategory(category)}
            >
              <span>{categories[category]}</span>
              {count !== undefined && (
                <span className="technical-category-count" aria-label={`${count} cadastrados`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="sr-only" role="status">
        {reorderStatus}
      </p>

      {fields.length === 0 ? (
        <p className="field-help">
          Nenhum campo configurado para {categories[selectedCategory]}. Adicione um campo abaixo ou
          restaure o padrão da categoria.
        </p>
      ) : (
        <div className="technical-fields-list">
          {fields.map((field, index) => {
            const primaryInputId = `${idPrefix}-${selectedCategory}-${field.id}-label`;
            const choiceToggleId = `${idPrefix}-${selectedCategory}-${field.id}-choice`;
            const canUseChoice = field.builtin !== "location" && field.builtin !== "year";
            const hint = field.builtin ? builtinHints[field.builtin] : undefined;
            const choiceOptions =
              field.kind === "choice"
                ? (() => {
                    const opts = getChoiceOptions(field);
                    return opts.length >= 2 ? opts : [opts[0] ?? field.label, ""];
                  })()
                : [];

            return (
              <div className="technical-field-card" key={`${selectedCategory}-${field.id}`}>
                <div className="technical-field-card-header">
                  <div className="technical-field-card-meta">
                    <span className="technical-field-index">Campo {index + 1}</span>
                    {hint && <span className="technical-field-badge">{hint}</span>}
                  </div>
                  <div className="technical-field-card-controls">
                    {canUseChoice && (
                      <label className="checkbox-label technical-field-choice-toggle" htmlFor={choiceToggleId}>
                        <input
                          id={choiceToggleId}
                          type="checkbox"
                          checked={field.kind === "choice"}
                          disabled={disabled}
                          onChange={(event) => toggleChoice(field, event.target.checked)}
                        />
                        <span>Seleção entre opções</span>
                      </label>
                    )}
                    <div className="technical-field-order-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover campo ${field.label || index + 1} para cima`}
                        disabled={disabled || index === 0}
                        onClick={() => moveField(index, index - 1)}
                      >
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover campo ${field.label || index + 1} para baixo`}
                        disabled={disabled || index === fields.length - 1}
                        onClick={() => moveField(index, index + 1)}
                      >
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-button delete-button"
                        aria-label={`Remover campo ${field.label || index + 1}`}
                        disabled={disabled}
                        onClick={() => removeField(field.id)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {field.kind === "choice" ? (
                  <>
                    <div className="technical-choice-options">
                      {choiceOptions.map((option, optionIndex) => {
                        const optionInputId = `${idPrefix}-${selectedCategory}-${field.id}-opt-${optionIndex}`;
                        const focusKey = `${field.id}:${optionIndex}`;
                        return (
                          <div className="technical-choice-option" key={optionIndex}>
                            <div className="technical-choice-option-header">
                              <label htmlFor={optionInputId}>Opção {optionIndex + 1}</label>
                              {choiceOptions.length > 2 && (
                                <button
                                  type="button"
                                  className="icon-button delete-button technical-choice-remove-option"
                                  aria-label={`Remover opção ${optionIndex + 1}${option ? ` (${option})` : ""}`}
                                  disabled={disabled}
                                  onClick={() => removeChoiceOption(field.id, optionIndex)}
                                >
                                  <X size={14} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            <Input
                              ref={(node) => {
                                if (node) fieldInputs.current.set(focusKey, node);
                                else fieldInputs.current.delete(focusKey);
                              }}
                              id={optionInputId}
                              name={`technical_field_${field.id}_option_${optionIndex + 1}`}
                              value={option}
                              maxLength={80}
                              placeholder={
                                optionIndex === 0
                                  ? "Ex.: Interiores"
                                  : optionIndex === 1
                                    ? "Ex.: Paisagismo"
                                    : "Ex.: Iluminação"
                              }
                              required
                              disabled={disabled}
                              onChange={(event) =>
                                updateChoiceOption(field.id, optionIndex, event.target.value)
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="technical-choice-footer">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="technical-choice-add-button"
                        disabled={disabled || choiceOptions.length >= MAX_CHOICE_OPTIONS}
                        onClick={() => addChoiceOption(field.id)}
                      >
                        <Plus size={14} aria-hidden="true" />
                        Adicionar opção
                      </Button>
                      <p className="field-help">
                        No editor do projeto, você poderá escolher qual dessas opções será exibida
                        neste campo.
                      </p>
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor={primaryInputId}>Nome do campo</label>
                    <Input
                      ref={(node) => {
                        const focusKey = `${field.id}:0`;
                        if (node) fieldInputs.current.set(focusKey, node);
                        else fieldInputs.current.delete(focusKey);
                      }}
                      id={primaryInputId}
                      name={`technical_field_${field.id}_label`}
                      value={field.label}
                      maxLength={80}
                      placeholder="Ex.: Iluminação"
                      required
                      disabled={disabled}
                      onChange={(event) =>
                        updateField(field.id, (current) => ({
                          ...current,
                          label: event.target.value,
                        }))
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="technical-fields-toolbar">
        <Button
          type="button"
          variant="outline"
          disabled={disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY}
          onClick={() => addField("fixed")}
        >
          <Plus size={16} aria-hidden="true" />
          Adicionar campo
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY}
          onClick={() => addField("choice")}
        >
          <Plus size={16} aria-hidden="true" />
          Adicionar seleção
        </Button>
        {missingArchitects && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY}
            onClick={() => restoreBuiltin("architects")}
          >
            Restaurar Arquitetura
          </Button>
        )}
        {missingLocation && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY}
            onClick={() => restoreBuiltin("location")}
          >
            Restaurar Localização
          </Button>
        )}
        {missingYear && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled || fields.length >= MAX_TECHNICAL_FIELDS_PER_CATEGORY}
            onClick={() => restoreBuiltin("year")}
          >
            Restaurar Ano
          </Button>
        )}
        {!isDefault && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={restoreCategoryDefaults}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Restaurar padrão da categoria
          </Button>
        )}
      </div>
    </section>
  );
}
