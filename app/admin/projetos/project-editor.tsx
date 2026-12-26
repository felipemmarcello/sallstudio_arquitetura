import { MediaImage } from "@/components/media-image";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "@/lib/navigation";
import { Navigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Upload,
  Check,
  Eye,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { DeleteDialog } from "./delete-dialog";
import {
  categories,
  defaultCategoryTechnicalFields,
  findTechnicalFieldEntryIndex,
  getCategoryTechnicalFields,
  getChoiceOptions,
  mediaUrl,
  normalizeProjectTechnicalFieldsForCategory,
  resolveChoiceLabel,
  type AdminProject,
  type CategoryTechnicalField,
  type CategoryTechnicalFieldsMap,
  type Project,
  type Media,
  type Category,
} from "@/lib/types";
import { saveProjectGallery } from "@/lib/api/publication";
import { projectSchema } from "@/lib/validation";
import { prepareImage, type PreparedImage } from "@/lib/upload";
import { UnsavedChanges } from "../navegacao/unsaved-changes";
type Draft = Omit<
  Project,
  "id" | "published" | "created_at" | "updated_at" | "slug" | "sort_order" | "cover" | "slideshow_image_ids"
> & { slideshow_image_ids: string[] };
type PendingUpload = {
  id: string;
  name: string;
  status: "waiting" | "preparing" | "uploading" | "done";
  percent?: number;
};
type GallerySlot = { left: number; top: number; width: number; height: number };
type GalleryLayout = { slots: GallerySlot[]; width: number; height: number };
type ImageDrag = { from: number; to: number | null; layout: GalleryLayout };

function readGalleryLayout(grid: HTMLDivElement, { width, height }: DOMRect): GalleryLayout {
  const slots = Array.from(grid.querySelectorAll<HTMLElement>(":scope > article"), (card) => ({
    left: card.offsetLeft,
    top: card.offsetTop,
    width: card.offsetWidth,
    height: card.offsetHeight,
  }));
  return { slots, width, height };
}

function galleryDropIndex({ slots }: GalleryLayout, from: number, x: number, y: number) {
  const nextRow = slots.findIndex((slot) => slot.top !== slots[0].top);
  const columns = nextRow === -1 ? slots.length : nextRow;
  let before = 0;
  if (columns === 1) {
    while (before < slots.length && y >= slots[before].top + slots[before].height / 2) before++;
  } else {
    while (before + columns < slots.length) {
      const row = slots[before];
      const next = slots[before + columns];
      if (y < (row.top + row.height + next.top) / 2) break;
      before += columns;
    }
    const end = Math.min(before + columns, slots.length);
    while (before < end && x >= slots[before].left + slots[before].width / 2) before++;
  }
  return before > from ? before - 1 : before;
}

function galleryDragStyle(drag: ImageDrag | null, index: number) {
  if (!drag || drag.to === null) return;
  const { from, to, layout: { slots } } = drag;
  let position = index;
  if (index === from) position = to;
  else if (index > from && index <= to) position = index - 1;
  else if (index >= to && index < from) position = index + 1;
  if (index === position) return;
  const current = slots[index];
  const next = slots[position];
  return { translate: `${next.left - current.left}px ${next.top - current.top}px` };
}

const blank: Draft = {
  title: "",
  category: "casas",
  description: "",
  location: "",
  year: null,
  area: "",
  architects: "",
  photography: "",
  technical_fields: [],
  cover_id: null,
  slideshow_image_ids: [],
};
function formatArea(value: string) {
  const number = value
    .trim()
    .replace(/(?:\s*m(?:²|2|\^2))+\s*$/i, "")
    .trim();
  return number ? `${number} m²` : "";
}
function toDraft(p: Project, images: Media[]): Draft {
  return { title: p.title, category: p.category, description: p.description,
    location: p.location, year: p.year, area: formatArea(p.area), architects: p.architects,
    photography: p.photography, technical_fields: p.technical_fields, cover_id: p.cover_id,
    slideshow_image_ids: images.filter(({ id }) => p.slideshow_image_ids?.includes(id) ?? false).map(({ id }) => id),
  };
}
type ProjectEditorProps = {
  initialImages?: Media[];
  categoryTechnicalFields?: CategoryTechnicalFieldsMap;
} & (
  | { readOnly: true; initial: Project }
  | { readOnly?: false; initial?: AdminProject }
);

export function ProjectEditor(props: ProjectEditorProps) {
  const {
    initial,
    initialImages = [],
    readOnly = false,
    categoryTechnicalFields = defaultCategoryTechnicalFields,
  } = props;
  const isNewFlow = !initial;
  const categoryId = useId();
  const fieldIdPrefix = useId();
  const [record, setRecord] = useState(props.readOnly ? undefined : props.initial);
  const project = record ?? initial;
  const [pendingProjectId] = useState(() => crypto.randomUUID());
  const [publishedProjectId, setPublishedProjectId] = useState<string>();
  const [draft, setDraft] = useState<Draft>(() => initial ? toDraft(initial, initialImages) : blank);
  const [choiceSelections, setChoiceSelections] = useState<Record<string, string>>({});
  const [images, setImages] = useState(initialImages);
  const [imageDrag, setImageDrag] = useState<ImageDrag | null>(null);
  const galleryGrid = useRef<HTMLDivElement>(null);
  const [reorderStatus, setReorderStatus] = useState("");
  const reorderFocus = useRef<HTMLButtonElement | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const previewResources = useRef(new Map<string, string>());
  const preparedImages = useRef(new Map<string, PreparedImage>());
  const operationActive = useRef(false);
  const [selectedImage, setSelectedImage] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const needsPublication = !project?.published;
  const activeCategoryFields = getCategoryTechnicalFields(categoryTechnicalFields, draft.category);
  const matchedFieldEntries = (() => {
    const consumed = new Set<number>();
    return activeCategoryFields.map((field) => {
      if (field.builtin) return { field, entryIndex: -1 };
      const entryIndex = findTechnicalFieldEntryIndex(
        draft.technical_fields,
        field,
        draft.category,
        consumed,
      );
      if (entryIndex !== -1) consumed.add(entryIndex);
      return { field, entryIndex };
    });
  })();
  useEffect(() => () => {
    for (const url of previewResources.current.values()) URL.revokeObjectURL(url);
  }, []);
  useLayoutEffect(() => {
    reorderFocus.current?.focus({ preventScroll: true });
    reorderFocus.current = null;
  }, [images]);
  function update<K extends keyof Draft>(field: K, value: Draft[K]) {
    if (readOnly) return;
    setDraft((current) => ({ ...current, [field]: value }));
    setDirty(true);
    setNotice("");
  }
  function updateCustomTechnicalField(
    definition: CategoryTechnicalField,
    entryIndex: number,
    chosenLabel: string,
    value: string,
  ) {
    if (readOnly) return;
    setDraft((current) => {
      const nextFields = [...current.technical_fields];
      if (!value) {
        if (entryIndex !== -1) nextFields.splice(entryIndex, 1);
      } else if (entryIndex !== -1) {
        nextFields[entryIndex] = { field_id: definition.id, label: chosenLabel, value };
      } else {
        nextFields.push({ field_id: definition.id, label: chosenLabel, value });
      }
      return { ...current, technical_fields: nextFields };
    });
    setDirty(true);
    setNotice("");
  }
  function updateChoiceSelection(
    definition: CategoryTechnicalField,
    entryIndex: number,
    nextLabel: string,
  ) {
    if (readOnly) return;
    setChoiceSelections((current) => ({ ...current, [definition.id]: nextLabel }));
    if (entryIndex !== -1) {
      setDraft((current) => {
        const nextFields = [...current.technical_fields];
        const existing = nextFields[entryIndex];
        if (existing) {
          nextFields[entryIndex] = {
            ...existing,
            field_id: definition.id,
            label: nextLabel,
          };
        }
        return { ...current, technical_fields: nextFields };
      });
    }
    setDirty(true);
    setNotice("");
  }
  async function finishSave() {
    if (readOnly || operationActive.current) return;
    operationActive.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!images.length) throw new Error("Adicione ao menos uma foto antes de publicar.");
      const normalized = normalizeProjectTechnicalFieldsForCategory(
        draft,
        activeCategoryFields,
        choiceSelections,
      );
      const values = projectSchema.safeParse({
        ...draft,
        ...normalized,
        area: formatArea(draft.area),
        cover_id: draft.cover_id || images[0].id,
      });
      if (!values.success) throw new Error(values.error.issues[0].message);

      const gallery = images.map(({ id }) => id);
      const photos = gallery.flatMap((id) => {
        const photo = preparedImages.current.get(id);
        return photo ? [photo] : [];
      });
      setPendingUploads(photos.map(({ image, name }) => ({ id: image.id, name, status: "waiting" })));
      const saved = await saveProjectGallery(record?.id || pendingProjectId, record, values.data, gallery, photos, (progress) => {
        setNotice(progress.stage === "saving" ? "Preparando gravação…"
          : progress.stage === "publishing" ? "Salvando o projeto…" : "Enviando imagens…");
        if (progress.imageId) setPendingUploads((current) => current.map((item) =>
          item.id === progress.imageId ? { ...item, status: progress.percent === 100 ? "done" : "uploading", percent: progress.percent } : item));
      });
      for (const url of previewResources.current.values()) URL.revokeObjectURL(url);
      previewResources.current.clear();
      preparedImages.current.clear();
      setPreviewUrls({});
      setRecord(saved);
      setDraft(toDraft(saved, images));
      setChoiceSelections({});
      setDirty(false);
      setNotice(needsPublication ? "Projeto publicado no site." : "Alterações salvas.");
      if (!record) setPublishedProjectId(saved.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível salvar.");
      setNotice("");
    } finally {
      setBusy(false);
      setPendingUploads([]);
      operationActive.current = false;
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await finishSave();
  }
  async function upload(
    files: File[],
  ) {
    if (readOnly || !files.length || operationActive.current) return;
    if (images.length + files.length > 400) {
      setError("Cada projeto pode ter até 400 imagens.");
      return;
    }
    operationActive.current = true;
    const projectId = record?.id || pendingProjectId;
    setUploading(true);
    setError("");
    setNotice("");
    const added: Media[] = [];
    const failures: string[] = [];
    const queue = files.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      status: "waiting" as const,
    }));
    setPendingUploads(queue);
    try {
      for (let i = 0; i < files.length; i++) {
        const pending = queue[i];
        setPendingUploads((current) =>
          current.map((item) =>
            item.id === pending.id ? { ...item, status: "preparing" } : item,
          ),
        );
        try {
          const photo = await prepareImage(files[i], "project", projectId);
          const image = photo.image;
          preparedImages.current.set(image.id, photo);
          const url = URL.createObjectURL(photo.blob);
          previewResources.current.set(image.id, url);
          setPreviewUrls((current) => ({ ...current, [image.id]: url }));
          added.push(image);
          setImages((current) => [...current, image]);
        } catch (e) {
          failures.push(
            files[i].name + ": " +
              (e instanceof Error ? e.message : "falha no envio."),
          );
        } finally {
          setPendingUploads((current) =>
            current.filter((item) => item.id !== pending.id),
          );
        }
      }
      if (added.length) {
        setDraft((current) => current.cover_id ? current : { ...current, cover_id: added[0].id });
        setDirty(true);
      }
      if (failures.length)
        setError("Não foi possível carregar: " + failures.join("; "));
      if (added.length) {
        setNotice(added.length + " imagem(ns) adicionada(s) ao rascunho.");
      }
    } finally {
      setUploading(false);
      setPendingUploads([]);
      operationActive.current = false;
    }
  }
  function moveImage(from: number, to: number, control?: HTMLButtonElement) {
    if (readOnly || operationActive.current || from < 0 || to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [image] = next.splice(from, 1);
    next.splice(to, 0, image);
    if (control && document.activeElement === control) {
      const alternate = to === 0 ? control.nextElementSibling : control.previousElementSibling;
      reorderFocus.current = (to === 0 || to === images.length - 1) && alternate instanceof HTMLButtonElement
        ? alternate : control;
    }
    setImages(next);
    setReorderStatus(`Foto ${from + 1} movida para a posição ${to + 1} de ${images.length}.`);
    setDirty(true);
    setError("");
    setNotice("");
  }
  async function removeImage(id: string) {
    if (readOnly) return;
    const remaining = images.filter((image) => image.id !== id);
    setImages(remaining);
    const previewUrl = previewResources.current.get(id);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewResources.current.delete(id);
    setPreviewUrls((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    preparedImages.current.delete(id);
    setSelectedImage(null);
    setDraft((current) => ({
      ...current,
      cover_id: current.cover_id === id ? remaining[0]?.id ?? null : current.cover_id,
      slideshow_image_ids: current.slideshow_image_ids.filter((imageId) => imageId !== id),
    }));
    setDirty(true);
    setNotice("Imagem removida do rascunho.");
  }
  const disabled = readOnly || busy || uploading;
  const canReorder = !disabled && images.length > 1;
  function imageDropPosition(event: React.DragEvent<HTMLDivElement>, drag: ImageDrag) {
    const grid = event.currentTarget;
    const bounds = grid.getBoundingClientRect();
    const layout = drag.layout.width === bounds.width && drag.layout.height === bounds.height
      ? drag.layout : readGalleryLayout(grid, bounds);
    // Use the original grid slots so moving cards cannot change the hit targets.
    const to = galleryDropIndex(layout, drag.from, event.clientX - bounds.left, event.clientY - bounds.top);
    return layout === drag.layout && to === drag.to ? drag : { ...drag, to, layout };
  }
  function movePreview(delta: number) {
    setSelectedImage((current) =>
      current === null ? null : (current + delta + images.length) % images.length,
    );
  }
  if (publishedProjectId) return <Navigate to={"/admin/projetos/" + publishedProjectId} replace />;
  return (
    <>
      <UnsavedChanges dirty={dirty} busy={busy || uploading} />
      <Link href="/admin" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Voltar aos projetos
      </Link>
      <div className="admin-page-heading">
        <div>
          <span className="eyebrow">
            {isNewFlow ? "NOVO PROJETO" : project?.published ? "PUBLICADO" : "PROJETO"}
          </span>
          <h1>{isNewFlow ? "Novo projeto" : "Editar projeto"}</h1>
          {!readOnly && <p>
            {isNewFlow
              ? "Preencha os campos, carregue as imagens e clique em Publicar."
              : project?.published
              ? "As alterações salvas serão atualizadas no site."
              : "Atualize as informações, adicione as fotos e clique em Publicar."}
          </p>}
        </div>
        {project && !isNewFlow && (
          <Button asChild variant="outline">
            <Link
              href={readOnly ? `/projetos/${project.category}/${project.slug}` : `/admin/projetos/${project.id}/preview`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Eye size={17} aria-hidden="true" />
              {readOnly ? "Ver projeto" : "Visualizar salvo"}
            </Link>
          </Button>
        )}
      </div>
      {readOnly && <p className="form-notice">Prévia local da edição. Os campos e as ações de alteração estão bloqueados.</p>}
      <form className="editor-form" onSubmit={submit}>
        <fieldset disabled={disabled} className="editor-fieldset">
          <legend className="sr-only">Dados do projeto</legend>
          <section className="editor-section">
            <h2>O projeto</h2>
            <label>
              Nome do projeto
              <Input
                value={draft.title}
                maxLength={120}
                onChange={(e) => update("title", e.target.value)}
                placeholder="Nome do projeto"
              />
            </label>
            <div>
              <label htmlFor={categoryId}>Categoria</label>
              <Select
                name="category"
                value={draft.category}
                onValueChange={(v) => update("category", v as Category)}
                disabled={disabled}
              >
                <SelectTrigger id={categoryId} className="editor-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(categories).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label>
              Descrição
              <Textarea
                value={draft.description}
                maxLength={12000}
                onChange={(e) => update("description", e.target.value)}
                rows={5}
                placeholder="Conte a ideia por trás do projeto."
              />
            </label>
          </section>
          <section className="editor-section">
            <h2>Ficha técnica</h2>
            <p className="field-help">Campos vazios não aparecem no site.</p>
            {matchedFieldEntries.length === 0 ? (
              <p className="field-help">
                Nenhum campo configurado para esta categoria. Você pode configurá-los em Dados do
                site → Ficha técnica.
              </p>
            ) : (
              <div className="project-technical-grid">
                {matchedFieldEntries.map(({ field, entryIndex }) => {
                  const inputId = `${fieldIdPrefix}-${field.id}`;
                  if (field.builtin === "architects") {
                    return (
                      <div key={field.id}>
                        <label htmlFor={inputId}>{field.label}</label>
                        <Input
                          id={inputId}
                          name="architects"
                          value={draft.architects}
                          maxLength={400}
                          onChange={(e) => update("architects", e.target.value)}
                        />
                      </div>
                    );
                  }
                  if (field.builtin === "location") {
                    return (
                      <div key={field.id}>
                        <label htmlFor={inputId}>{field.label}</label>
                        <Input
                          id={inputId}
                          name="location"
                          value={draft.location}
                          maxLength={180}
                          onChange={(e) => update("location", e.target.value)}
                          placeholder="Cidade, estado"
                        />
                      </div>
                    );
                  }
                  if (field.builtin === "year") {
                    return (
                      <div key={field.id}>
                        <label htmlFor={inputId}>{field.label}</label>
                        <Input
                          id={inputId}
                          name="year"
                          value={draft.year ?? ""}
                          type="number"
                          min={1900}
                          max={2200}
                          onChange={(e) => update("year", e.target.value ? Number(e.target.value) : null)}
                        />
                      </div>
                    );
                  }

                  const entry = entryIndex !== -1 ? draft.technical_fields[entryIndex] : undefined;
                  const choiceOptions = field.kind === "choice" ? getChoiceOptions(field) : [];
                  if (field.kind === "choice" && choiceOptions.length >= 2) {
                    const selectId = `${inputId}-choice`;
                    const selectedLabel = resolveChoiceLabel(
                      field,
                      choiceSelections[field.id] ?? entry?.label,
                    );
                    return (
                      <div key={field.id} className="project-technical-choice">
                        <label htmlFor={selectId} className="sr-only">
                          Tipo de crédito ({choiceOptions.join(", ")})
                        </label>
                        <Select
                          name={`technical_choice_${field.id}`}
                          value={selectedLabel}
                          disabled={disabled}
                          onValueChange={(value) => updateChoiceSelection(field, entryIndex, value)}
                        >
                          <SelectTrigger
                            id={selectId}
                            size="sm"
                            className="bg-background project-technical-choice-trigger"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent position="popper" align="start" sideOffset={4}>
                            {choiceOptions.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <label htmlFor={inputId} className="sr-only">
                          {selectedLabel}
                        </label>
                        <Input
                          id={inputId}
                          name={`technical_field_${field.id}`}
                          value={entry?.value ?? ""}
                          maxLength={500}
                          onChange={(e) =>
                            updateCustomTechnicalField(field, entryIndex, selectedLabel, e.target.value)
                          }
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={field.id}>
                      <label htmlFor={inputId}>{field.label}</label>
                      <Input
                        id={inputId}
                        name={`technical_field_${field.id}`}
                        value={entry?.value ?? ""}
                        maxLength={500}
                        onChange={(e) =>
                          updateCustomTechnicalField(field, entryIndex, field.label, e.target.value)
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="form-success" role="status">
            {notice}
          </p>
        )}
        <section className="editor-section gallery-editor">
        <div className="section-heading">
          <div>
            <h2>Imagens do projeto</h2>
          </div>
          <label className={"upload-control " + (disabled ? "is-disabled" : "")}>
            <Upload size={17} aria-hidden="true" />
            Adicionar fotos
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={disabled}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                void upload(files);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {isNewFlow && (
          <p className="form-notice">
            Confira as fotos e escolha a capa. Clique em Publicar para salvar o projeto e enviar as imagens.
          </p>
        )}
        {!readOnly && images.length > 0 && (
          <p className="field-help">Marque as fotos para o slide da página inicial e salve o projeto. Elas serão exibidas em ordem aleatória.</p>
        )}
        {!readOnly && images.length > 1 && (
          <p className="field-help">Arraste uma foto até abrir espaço na posição desejada ou use as setas.</p>
        )}
        {pendingUploads.length > 0 && (
          <div className="upload-queue" aria-label="Envio de imagens">
            {pendingUploads.map((image) => (
              <div className="upload-queue-item" key={image.id}>
                <div className="upload-queue-label">
                  <span title={image.name}>{image.name}</span>
                  <span>{image.status === "preparing" ? "Carregando" : image.status === "done" ? "Enviada"
                    : image.status === "uploading" ? "Enviando" + (image.percent !== undefined ? ` ${image.percent}%` : "") : "Na fila"}</span>
                </div>
                <div
                  className={
                    "uploading-image-progress " +
                    (image.status === "uploading" || image.status === "preparing" ? "is-active" : "")
                  }
                  role="progressbar"
                  aria-label={image.name}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={image.percent}
                  aria-valuetext={
                    image.status === "preparing" ? "Carregando" : image.status === "done" ? "Enviada" : image.status === "uploading" ? "Enviando" : "Na fila"
                  }
                >
                  <span style={image.percent === undefined ? undefined : {
                    width: `${image.percent}%`, animation: "none", transform: "none",
                  }} />
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="sr-only" role="status">{reorderStatus}</p>
        <div
          className="admin-gallery"
          ref={galleryGrid}
          data-reordering={imageDrag !== null || undefined}
          onDragOver={(event) => {
            if (!canReorder || !imageDrag) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setImageDrag(imageDropPosition(event, imageDrag));
          }}
          onDragLeave={(event) => {
            if (!imageDrag || imageDrag.to === null) return;
            const { currentTarget, relatedTarget, clientX, clientY } = event;
            if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return;
            const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
            if (clientX >= left && clientX <= right && clientY >= top && clientY <= bottom) return;
            setImageDrag({ ...imageDrag, to: null });
          }}
          onDrop={(event) => {
            if (!canReorder || !imageDrag) return;
            event.preventDefault();
            const { from, to } = imageDropPosition(event, imageDrag);
            setImageDrag(null);
            if (to !== null) moveImage(from, to);
          }}
        >
          {images.map((image, index) => (
            <article
              key={image.id}
              data-dragging={(imageDrag?.from === index && imageDrag.to !== null) || undefined}
              style={galleryDragStyle(imageDrag, index)}
            >
              <div className="admin-gallery-photo">
                <button
                  type="button"
                  className="admin-gallery-image"
                  draggable={canReorder}
                  onDragStart={(event) => {
                    const grid = galleryGrid.current;
                    if (!grid || !canReorder) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("application/x-project-image", image.id);
                    setImageDrag({ from: index, to: null, layout: readGalleryLayout(grid, grid.getBoundingClientRect()) });
                  }}
                  onDragEnd={() => setImageDrag(null)}
                  onClick={() => setSelectedImage(index)}
                  aria-label={"Ampliar imagem " + (index + 1) + " do projeto"}
                >
                  <MediaImage
                    src={previewUrls[image.id] || mediaUrl(image.id)}
                    media={image.source}
                    alt={image.alt || "Imagem do projeto"}
                    width={image.width}
                    height={image.height}
                    loading="lazy"
                    sizes="(max-width: 700px) 92vw, (max-width: 950px) 46vw, 24vw"
                    draggable={false}
                  />
                </button>
                {draft.cover_id === image.id && (
                  <span className="cover-badge">
                    <Check size={14} aria-hidden="true" />
                    Capa
                  </span>
                )}
                <DeleteDialog
                  label="Remover imagem"
                  description="A remoção ficará no rascunho até você salvar o projeto."
                  confirmLabel="Remover do rascunho"
                  busyLabel="Removendo…"
                  onConfirm={() => removeImage(image.id)}
                  disabled={disabled}
                  iconOnly
                />
              </div>
                <div className="admin-gallery-body">
                  <label className="checkbox-label slideshow-checkbox">
                    <input
                      type="checkbox"
                      name="slideshow_image_ids"
                      value={image.id}
                      checked={draft.slideshow_image_ids.includes(image.id)}
                      disabled={disabled}
                      onChange={(event) => update("slideshow_image_ids", event.target.checked
                        ? [...draft.slideshow_image_ids, image.id]
                        : draft.slideshow_image_ids.filter((id) => id !== image.id))}
                    />
                    <span>Exibir na Página Inicial<span className="sr-only">, foto {index + 1}</span></span>
                  </label>
                  <div className="image-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant={draft.cover_id === image.id ? "default" : "outline"}
                      disabled={disabled}
                      onClick={() => update("cover_id", image.id)}
                    >
                      Usar como capa
                    </Button>
                    <button
                      type="button"
                      aria-label={"Mover imagem " + (index + 1) + " para cima"}
                      className="icon-button"
                      disabled={index === 0 || disabled}
                      onClick={(event) => moveImage(index, index - 1, event.currentTarget)}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={"Mover imagem " + (index + 1) + " para baixo"}
                      className="icon-button"
                      disabled={index === images.length - 1 || disabled}
                      onClick={(event) => moveImage(index, index + 1, event.currentTarget)}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
            </article>
          ))}
        </div>
        </section>
        <div className="editor-actions">
          {dirty && <span>Alterações não salvas</span>}
          {(readOnly || needsPublication || dirty) && (
            <Button type="submit" className="solid-button" disabled={disabled}>
              {busy ? needsPublication ? "Publicando…" : "Salvando…" : needsPublication ? "Publicar" : "Salvar alterações"}
            </Button>
          )}
        </div>
      </form>
      <Dialog
        open={selectedImage !== null}
        onOpenChange={(open) => !open && setSelectedImage(null)}
      >
        <DialogContent
          className="lightbox"
          showCloseButton={false}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") movePreview(-1);
            if (e.key === "ArrowRight") movePreview(1);
          }}
        >
          <DialogTitle className="sr-only">
            {(project?.title || "Projeto") + " — galeria"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Use as setas para navegar. Escape fecha a imagem.
          </DialogDescription>
          <DialogClose
            className="lightbox-close icon-button"
            aria-label="Fechar imagem"
          >
            <X aria-hidden="true" />
          </DialogClose>
          {selectedImage !== null && images[selectedImage] && (
            <>
              <MediaImage
                src={previewUrls[images[selectedImage].id] || mediaUrl(images[selectedImage].id)}
                media={images[selectedImage].source}
                alt={images[selectedImage].alt || project?.title || "Projeto"}
              />
              <span className="sr-only" aria-live="polite">
                Imagem {selectedImage + 1} de {images.length}
              </span>
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    className="lightbox-nav lightbox-prev"
                    onClick={() => movePreview(-1)}
                    aria-label="Imagem anterior"
                  >
                    <ChevronLeft size={32} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lightbox-nav lightbox-next"
                    onClick={() => movePreview(1)}
                    aria-label="Próxima imagem"
                  >
                    <ChevronRight size={32} aria-hidden="true" />
                  </button>
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
