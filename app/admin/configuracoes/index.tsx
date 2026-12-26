import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { UnsavedChanges } from "../navegacao/unsaved-changes";
import { Trash2, X } from "lucide-react";
import defaultFooterLogo from "@/components/images/logo/sallstudio-claro.png?footer-logo";
import instagramLogo from "@/components/images/contatos/instagram.png?social-icon";
import whatsappLogo from "@/components/images/contatos/whatsapp.png?social-icon";
import { MediaImage } from "@/components/media-image";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { formatWhatsApp, safeInstagramUrl } from "@/lib/contact";
import { IdentityTab } from "./identidade";
import { ArchitectsTab } from "./arquitetos";
import { ContactsTab } from "./contatos";
import { TechnicalFieldsTab } from "./ficha-tecnica";
import {
  categories,
  categoryIds,
  cloneCategoryTechnicalFields,
  getChoiceOptions,
  type Category,
  type CategoryTechnicalField,
  type CategoryTechnicalFieldsMap,
  type SiteSettings,
  type SiteImageKind,
  mediaUrl,
  siteImageFields,
} from "@/lib/types";
import { saveWebSettingsChanges } from "@/lib/api/settings-save";
import { prepareImage, type PreparedImage } from "@/lib/upload";
import { settingsSchema } from "@/lib/validation";
import { isLocalPreview } from "@/lib/site-mode";
import { editableSettings, mergeSettingsTab, settingsTabIds, settingsTabs, settingsTabForField, settingsTabForImage, type SettingsTab } from "@/lib/settings-tabs";
type Settings = SiteSettings;
type RemovedCategoryFields = {
  category: Category;
  projectCount: number;
  fields: CategoryTechnicalField[];
  removesLocation: boolean;
  removesYear: boolean;
};

function findRemovedTechnicalFields(
  saved: CategoryTechnicalFieldsMap,
  draft: CategoryTechnicalFieldsMap,
  projectCounts?: Partial<Record<Category, number>>,
): RemovedCategoryFields[] {
  const removals: RemovedCategoryFields[] = [];
  for (const category of categoryIds) {
    const oldList = saved[category] ?? [];
    const nextList = draft[category] ?? [];
    const nextIds = new Set(nextList.map((field) => field.id));
    const removed = oldList.filter((field) => {
      if (field.builtin === "location" || field.builtin === "year") {
        return !nextList.some((candidate) => candidate.builtin === field.builtin);
      }
      return !nextIds.has(field.id);
    });
    if (!removed.length) continue;
    const projectCount = projectCounts?.[category] ?? 0;
    const removesLocation = removed.some((field) => field.builtin === "location");
    const removesYear = removed.some((field) => field.builtin === "year");
    if (projectCount > 0 || removesLocation || removesYear) {
      removals.push({ category, projectCount, fields: removed, removesLocation, removesYear });
    }
  }
  return removals;
}

export function SettingsEditor({
  initial,
  projectPreviewImage,
  projectCountsByCategory,
}: {
  initial: Settings;
  projectPreviewImage?: string | null;
  projectCountsByCategory?: Partial<Record<Category, number>>;
}) {
  const [settings, setSettings] = useState(() => ({
    ...initial,
    guilherme_name: initial.guilherme_name ?? "Guilherme Marcello",
    anna_name: initial.anna_name ?? "Anna Beatriz",
    category_technical_fields: cloneCategoryTechnicalFields(initial.category_technical_fields),
    project_card_logo_size:
      Number.isInteger(initial.project_card_logo_size) &&
      initial.project_card_logo_size >= 40 &&
      initial.project_card_logo_size <= 200
        ? initial.project_card_logo_size
        : 110,
    project_card_logo_position_x:
      Number.isInteger(initial.project_card_logo_position_x) &&
      initial.project_card_logo_position_x >= 0 &&
      initial.project_card_logo_position_x <= 100
        ? initial.project_card_logo_position_x
        : 50,
    project_card_logo_position_y:
      Number.isInteger(initial.project_card_logo_position_y) &&
      initial.project_card_logo_position_y >= 0 &&
      initial.project_card_logo_position_y <= 100
        ? initial.project_card_logo_position_y
        : 50,
    footer_logo_id: initial.footer_logo_id ?? null,
    footer_logo_visible:
      typeof initial.footer_logo_visible === "boolean"
        ? initial.footer_logo_visible
        : true,
    footer_logo_size:
      Number.isInteger(initial.footer_logo_size) &&
      initial.footer_logo_size >= 10 &&
      initial.footer_logo_size <= 200
        ? initial.footer_logo_size
        : 100,
    footer_logo_position_x:
      Number.isInteger(initial.footer_logo_position_x) &&
      initial.footer_logo_position_x >= 0 &&
      initial.footer_logo_position_x <= 100
        ? initial.footer_logo_position_x
        : 50,
    footer_logo_position_y:
      Number.isInteger(initial.footer_logo_position_y) &&
      initial.footer_logo_position_y >= 0 &&
      initial.footer_logo_position_y <= 100
        ? initial.footer_logo_position_y
        : 50,
  }));
  const [savedSettings, setSavedSettings] = useState(settings);
  const [pendingImages, setPendingImages] = useState<
    Partial<Record<SiteImageKind, PreparedImage>>
  >({});
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const operationActive = useRef(false);
  const attemptedPhotos = useRef(new Map<string, PreparedImage>());
  const [draggingLogo, setDraggingLogo] = useState(false);
  const [draggingFooterLogo, setDraggingFooterLogo] = useState(false);
  const [footerFullPreviewDevice, setFooterFullPreviewDevice] = useState<
    "desktop" | "mobile" | null
  >(null);
  const footerFullPreviewDialogRef = useRef<HTMLDialogElement>(null);
  const footerFullPreviewTitleId = useId();
  const [dirtyTabs, setDirtyTabs] = useState<Partial<Record<SettingsTab, boolean>>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<SettingsTab>("identidade");
  const [requestedTab, setRequestedTab] = useState<SettingsTab | null>(null);
  const tabRefs = useRef<Partial<Record<SettingsTab, HTMLButtonElement | null>>>({});
  const [pendingRemovalConfirm, setPendingRemovalConfirm] = useState<{
    tab: SettingsTab;
    nextTab: SettingsTab | null;
    removals: RemovedCategoryFields[];
  } | null>(null);
  const dirty = Object.values(dirtyTabs).some(Boolean);
  const activeDirty = Boolean(dirtyTabs[activeTab]);
  const projectPreviewRef = useRef<HTMLDivElement>(null);
  const projectLogoDragOffset = useRef({ x: 0, y: 0 });
  const isDraggingProjectLogo = useRef(false);
  const activeFooterStageRef = useRef<HTMLElement | null>(null);
  const footerLogoDragStart = useRef({
    offsetX: 0,
    startY: 0,
    startPosY: 50,
  });
  const isDraggingFooterLogo = useRef(false);
  const [previewUrls, setPreviewUrls] = useState<Partial<Record<SiteImageKind, string>>>({});
  const previewResources = useRef(new Map<SiteImageKind, string>());
  const disabled = busy || preparing;
  useEffect(() => () => {
    previewResources.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  useEffect(() => {
    const dialog = footerFullPreviewDialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutside(event)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);
  function openFooterFullPreview(device: "desktop" | "mobile") {
    const dialog = footerFullPreviewDialogRef.current;
    if (!dialog) return;
    setFooterFullPreviewDevice(device);
    if (!dialog.open) dialog.showModal();
  }
  function markDirty(tab: SettingsTab) {
    setDirtyTabs((current) => ({ ...current, [tab]: true }));
  }
  function switchTab(tab: SettingsTab) {
    setActiveTab(tab);
    setError("");
    setNotice("");
  }
  function requestTab(tab: SettingsTab) {
    if (operationActive.current || tab === activeTab) return;
    if (activeDirty) setRequestedTab(tab);
    else switchTab(tab);
  }
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    if (disabled) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % settingsTabIds.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + settingsTabIds.length) % settingsTabIds.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = settingsTabIds.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = settingsTabIds[nextIndex];
    const button = tabRefs.current[nextTab];
    button?.focus();
    button?.scrollIntoView({ block: "nearest", inline: "nearest" });
    requestTab(nextTab);
  }
  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    if (operationActive.current) return;
    setSettings((s) => ({ ...s, [key]: value }));
    markDirty(settingsTabForField(key));
    setNotice("");
  }
  async function selectImage(file: File | undefined, kind: SiteImageKind) {
    if (!file || operationActive.current) return;
    operationActive.current = true;
    setPreparing(true);
    setError("");
    setNotice("Carregando imagem…");
    try {
      const photo = await prepareImage(file, kind);
      const previous = previewResources.current.get(kind);
      if (previous) URL.revokeObjectURL(previous);
      const url = URL.createObjectURL(photo.blob);
      previewResources.current.set(kind, url);
      setPreviewUrls((current) => ({ ...current, [kind]: url }));
      setPendingImages((current) => ({ ...current, [kind]: photo }));
      if (kind === "footer_logo") {
        setSettings((current) => ({ ...current, footer_logo_visible: true }));
      }
      markDirty(settingsTabForImage(kind));
      setNotice("Imagem carregada. Clique em Salvar alterações para aplicar.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível carregar a imagem.");
      setNotice("");
    } finally {
      setPreparing(false);
      operationActive.current = false;
    }
  }
  function imageSource(kind: SiteImageKind, imageId: string | null) {
    return previewUrls[kind] ?? (imageId ? mediaUrl(imageId) : null);
  }
  function removeImage(kind: SiteImageKind) {
    if (operationActive.current) return;
    const field = siteImageFields[kind];
    setPendingImages((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    setSettings((current) => ({
      ...current,
      [field]: null,
      ...(kind === "footer_logo" ? { footer_logo_visible: false } : {}),
    }));
    const url = previewResources.current.get(kind);
    if (url) URL.revokeObjectURL(url);
    previewResources.current.delete(kind);
    setPreviewUrls((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    markDirty(settingsTabForImage(kind));
    setError("");
    setNotice("Imagem marcada para remoção. Clique em Salvar alterações para aplicar.");
  }
  function removeImageControl(kind: SiteImageKind, imageId: string | null) {
    const hasDefaultFooter = kind === "footer_logo" && settings.footer_logo_visible;
    if (!imageSource(kind, imageId) && !hasDefaultFooter) return null;
    return (
      <Button
        variant="outline"
        className="remove-image-control"
        type="button"
        disabled={disabled || isLocalPreview}
        onClick={() => removeImage(kind)}
      >
        <Trash2 size={16} aria-hidden="true" />
        Remover imagem
      </Button>
    );
  }
  const projectCardLogoPreview = imageSource(
    "project_card_logo",
    settings.project_card_logo_id,
  );
  const projectLogoDimensions = pendingImages.project_card_logo
    ? {
        width: pendingImages.project_card_logo.image.width,
        height: pendingImages.project_card_logo.image.height,
      }
    : undefined;
  const footerLogoDimensions = pendingImages.footer_logo
    ? {
        width: pendingImages.footer_logo.image.width,
        height: pendingImages.footer_logo.image.height,
      }
    : undefined;
  const customFooterLogo = imageSource("footer_logo", settings.footer_logo_id);
  const usingDefaultFooterLogo = !customFooterLogo && settings.footer_logo_visible;
  const footerLogoPreview =
    customFooterLogo ?? (usingDefaultFooterLogo ? defaultFooterLogo.src : null);
  const instagramHref = safeInstagramUrl(settings.instagram);
  const instagramUser = instagramHref.match(
    /^https:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i,
  )?.[1];
  const whatsappLabel = formatWhatsApp(settings.whatsapp);
  function startProjectLogoDrag(event: React.PointerEvent<HTMLSpanElement>) {
    if (operationActive.current || isLocalPreview) return;
    const preview = projectPreviewRef.current;
    if (!preview) return;
    const bounds = preview.getBoundingClientRect();
    projectLogoDragOffset.current = {
      x:
        event.clientX -
        (bounds.left +
          (bounds.width * settings.project_card_logo_position_x) / 100),
      y:
        event.clientY -
        (bounds.top +
          (bounds.height * settings.project_card_logo_position_y) / 100),
    };
    isDraggingProjectLogo.current = true;
    setDraggingLogo(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveProjectLogo(event: React.PointerEvent<HTMLSpanElement>) {
    const preview = projectPreviewRef.current;
    if (operationActive.current || !isDraggingProjectLogo.current || !preview) return;
    const bounds = preview.getBoundingClientRect();
    const positionX = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          ((event.clientX - projectLogoDragOffset.current.x - bounds.left) /
            bounds.width) *
            100,
        ),
      ),
    );
    const positionY = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          ((event.clientY - projectLogoDragOffset.current.y - bounds.top) /
            bounds.height) *
            100,
        ),
      ),
    );
    setSettings((current) => ({
      ...current,
      project_card_logo_position_x: positionX,
      project_card_logo_position_y: positionY,
    }));
    markDirty("identidade");
    setNotice("");
  }
  function stopProjectLogoDrag(event: React.PointerEvent<HTMLSpanElement>) {
    isDraggingProjectLogo.current = false;
    setDraggingLogo(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function startFooterLogoDrag(event: React.PointerEvent<HTMLSpanElement>) {
    if (operationActive.current || isLocalPreview) return;
    const preview = event.currentTarget.parentElement;
    if (!preview) return;
    const bounds = preview.getBoundingClientRect();
    activeFooterStageRef.current = preview;
    footerLogoDragStart.current = {
      offsetX:
        event.clientX -
        (bounds.left +
          (bounds.width * settings.footer_logo_position_x) / 100),
      startY: event.clientY,
      startPosY: settings.footer_logo_position_y,
    };
    isDraggingFooterLogo.current = true;
    setDraggingFooterLogo(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveFooterLogo(event: React.PointerEvent<HTMLSpanElement>) {
    const preview = activeFooterStageRef.current;
    if (operationActive.current || !isDraggingFooterLogo.current || !preview) return;
    const bounds = preview.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const positionX = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          ((event.clientX - footerLogoDragStart.current.offsetX - bounds.left) /
            bounds.width) *
            100,
        ),
      ),
    );
    const verticalTravel = Math.max(24, bounds.height * 0.35);
    const positionY = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          footerLogoDragStart.current.startPosY +
            ((event.clientY - footerLogoDragStart.current.startY) /
              verticalTravel) *
              100,
        ),
      ),
    );
    setSettings((current) => ({
      ...current,
      footer_logo_position_x: positionX,
      footer_logo_position_y: positionY,
    }));
    markDirty("identidade");
    setNotice("");
  }
  function stopFooterLogoDrag(event: React.PointerEvent<HTMLSpanElement>) {
    isDraggingFooterLogo.current = false;
    activeFooterStageRef.current = null;
    setDraggingFooterLogo(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await saveTab(activeTab);
  }
  async function saveTab(
    tab: SettingsTab,
    options: { skipRemovalConfirm?: boolean; nextTab?: SettingsTab | null } = {},
  ): Promise<boolean> {
    if (operationActive.current) return false;
    if (!dirtyTabs[tab]) return true;
    const tabSettings = mergeSettingsTab(savedSettings, settings, tab);
    const currentData = editableSettings(tabSettings);
    const validation = settingsSchema.safeParse(currentData);
    if (!validation.success) {
      setError(validation.error.issues[0].message);
      setNotice("As alterações continuam pendentes. Clique em Salvar alterações para tentar novamente.");
      return false;
    }
    if (tab === "ficha-tecnica" && !options.skipRemovalConfirm) {
      const removals = findRemovedTechnicalFields(
        savedSettings.category_technical_fields,
        validation.data.category_technical_fields,
        projectCountsByCategory,
      );
      if (removals.length > 0) {
        setError("");
        setRequestedTab(null);
        setPendingRemovalConfirm({ tab, nextTab: options.nextTab ?? null, removals });
        return false;
      }
    }
    operationActive.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const tabPhotos = Object.fromEntries(Object.entries(pendingImages).filter(([kind]) => settingsTabForImage(kind as SiteImageKind) === tab));
      const currentPhotos = Object.values(tabPhotos);
      currentPhotos.forEach((photo) => attemptedPhotos.current.set(photo.image.id, photo));
      const currentIds = new Set(currentPhotos.map((photo) => photo.image.id));
      const discarded = [...attemptedPhotos.current.values()].filter((photo) => settingsTabForImage(photo.image.kind as SiteImageKind) === tab && !currentIds.has(photo.image.id));
      const result = await saveWebSettingsChanges(validation.data, tabPhotos, (progress) => {
        setNotice(progress.stage === "saving" ? "Salvando informações do site…"
          : progress.stage === "finishing" ? "Finalizando alterações…"
          : `Enviando imagens… ${progress.percent ?? 0}%`);
      }, discarded, tab);
      const saved = result.settings;
      setSavedSettings((current) => mergeSettingsTab(current, saved, tab));
      setSettings((current) => mergeSettingsTab(current, saved, tab));
      setPendingImages((current) => Object.fromEntries(Object.entries(current).filter(([kind]) => settingsTabForImage(kind as SiteImageKind) !== tab)));
      for (const kind of settingsTabs[tab].images) {
        const url = previewResources.current.get(kind);
        if (url) URL.revokeObjectURL(url);
        previewResources.current.delete(kind);
      }
      setPreviewUrls((current) => Object.fromEntries(Object.entries(current).filter(([kind]) => settingsTabForImage(kind as SiteImageKind) !== tab)));
      for (const [id, photo] of attemptedPhotos.current) {
        if (settingsTabForImage(photo.image.kind as SiteImageKind) === tab) attemptedPhotos.current.delete(id);
      }
      setDirtyTabs((current) => ({ ...current, [tab]: false }));
      if (tab === "ficha-tecnica") {
        const count = result.affectedProjects;
        setNotice(
          count > 0
            ? `Alterações salvas. ${count} ${count === 1 ? "projeto atualizado" : "projetos atualizados"}.`
            : "Alterações salvas. A ficha técnica foi atualizada.",
        );
      } else {
        setNotice(
          result.cleanupPending
            ? "Dados atualizados. Não foi possível excluir uma imagem anterior; há arquivos pendentes de limpeza."
            : "Alterações salvas. O site foi atualizado.",
        );
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setNotice("As alterações continuam pendentes. Clique em Salvar alterações para tentar novamente.");
      return false;
    } finally {
      setBusy(false);
      operationActive.current = false;
    }
  }
  return (
    <div className="settings-admin-page">
      <UnsavedChanges dirty={dirty} busy={disabled} />
      <div className="admin-page-heading">
        <div>
          <h1>Dados do site</h1>
        </div>
      </div>
      {isLocalPreview && <p className="form-notice">Modo de consulta local. Os dados exibidos vêm do site publicado quando disponíveis; alterações devem ser feitas no painel publicado.</p>}
      <form onSubmit={submit} className="editor-form" noValidate>
        <div className="settings-tabs" role="tablist" aria-label="Dados do site">
          {settingsTabIds.map((tab, index) => (
            <button
              key={tab}
              ref={(node) => { tabRefs.current[tab] = node; }}
              id={`settings-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls={`settings-panel-${tab}`}
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => requestTab(tab)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              disabled={disabled}
            >
              {settingsTabs[tab].label}
              {dirtyTabs[tab] && <span aria-hidden="true" title="Alterações não salvas"> •</span>}
            </button>
          ))}
        </div>
        <IdentityTab
          settings={settings}
          update={update}
          busy={disabled || isLocalPreview}
          imageSource={imageSource}
          selectImage={selectImage}
          removeImageControl={removeImageControl}
          projectCardLogoPreview={projectCardLogoPreview}
          projectLogoDimensions={projectLogoDimensions}
          projectPreviewImage={projectPreviewImage}
          projectPreviewRef={projectPreviewRef}
          draggingLogo={draggingLogo}
          startProjectLogoDrag={startProjectLogoDrag}
          moveProjectLogo={moveProjectLogo}
          stopProjectLogoDrag={stopProjectLogoDrag}
          footerLogoDimensions={footerLogoDimensions}
          draggingFooterLogo={draggingFooterLogo}
          startFooterLogoDrag={startFooterLogoDrag}
          moveFooterLogo={moveFooterLogo}
          stopFooterLogoDrag={stopFooterLogoDrag}
          onOpenFooterFullPreview={openFooterFullPreview}
          hidden={activeTab !== "identidade"}
        />
        <fieldset
          disabled={disabled || isLocalPreview}
          className="editor-fieldset"
          hidden={activeTab === "identidade" || activeTab === "ficha-tecnica"}
        >
          <ArchitectsTab
            settings={settings}
            busy={disabled}
            imageSource={imageSource}
            selectImage={selectImage}
            removeImageControl={removeImageControl}
            hidden={activeTab !== "arquitetos"}
          />
          <ContactsTab settings={settings} update={update} hidden={activeTab !== "contatos"} />
        </fieldset>
        <TechnicalFieldsTab
          fieldsMap={settings.category_technical_fields}
          projectCounts={projectCountsByCategory}
          busy={disabled}
          readOnly={isLocalPreview}
          hidden={activeTab !== "ficha-tecnica"}
          onChange={(next) => update("category_technical_fields", next)}
        />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="form-success">
            {notice}
          </p>
        )}
        {activeDirty && (
          <div className="editor-actions">
            <span>Alterações não salvas</span>
            <Button className="solid-button" disabled={disabled} type="submit">
              {busy ? "Salvando…" : "Salvar alterações"}
            </Button>
          </div>
        )}
      </form>
      <AlertDialog open={requestedTab !== null} onOpenChange={(open) => {
        if (!open && !disabled) setRequestedTab(null);
      }}>
        <AlertDialogContent>
          <AlertDialogTitle>Salvar alterações antes de mudar de aba?</AlertDialogTitle>
          <AlertDialogDescription>
            A aba {settingsTabs[activeTab].label} tem alterações não salvas.
            Continuar sem salvar mantém essas alterações pendentes nesta aba.
          </AlertDialogDescription>
          {error && <p role="alert" className="form-error">{error}</p>}
          {busy && <p role="status">{notice || "Salvando…"}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disabled}>Cancelar</AlertDialogCancel>
            <Button type="button" variant="outline" disabled={disabled} onClick={() => {
              if (requestedTab) switchTab(requestedTab);
              setRequestedTab(null);
            }}>Continuar sem salvar</Button>
            <AlertDialogAction disabled={disabled} onClick={async (event) => {
              event.preventDefault();
              if (requestedTab && await saveTab(activeTab, { nextTab: requestedTab })) {
                switchTab(requestedTab);
                setRequestedTab(null);
              }
            }}>{busy ? "Salvando…" : "Salvar e continuar"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={pendingRemovalConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !disabled) setPendingRemovalConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>Confirmar remoção de campos?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="technical-removal-summary">
              <p>
                Remover campos da ficha técnica também apagará os valores preenchidos nesses campos
                nos projetos já cadastrados da categoria correspondente. Esta ação não pode ser
                desfeita.
              </p>
              <ul>
                {pendingRemovalConfirm?.removals.map((item) => (
                  <li key={item.category}>
                    <strong>{categories[item.category]}</strong>
                    {item.projectCount > 0 && (
                      <>
                        {" "}
                        ({item.projectCount}{" "}
                        {item.projectCount === 1 ? "projeto cadastrado" : "projetos cadastrados"})
                      </>
                    )}
                    :{" "}
                    {item.fields
                      .map((field) =>
                        field.kind === "choice"
                          ? getChoiceOptions(field).join(" / ")
                          : field.label,
                      )
                      .join(", ")}
                  </li>
                ))}
              </ul>
              {pendingRemovalConfirm?.removals.some(
                (item) => item.removesLocation || item.removesYear,
              ) && (
                <p>
                  Atenção: <strong>Localização</strong> e <strong>Ano</strong> também aparecem nos
                  cards do portfólio e <strong>Ano</strong> ordena os projetos recentes na página
                  inicial.
                </p>
              )}
            </div>
          </AlertDialogDescription>
          {error && <p role="alert" className="form-error">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disabled}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={disabled}
              onClick={async (event) => {
                event.preventDefault();
                if (!pendingRemovalConfirm) return;
                const { tab, nextTab } = pendingRemovalConfirm;
                if (await saveTab(tab, { skipRemovalConfirm: true })) {
                  setPendingRemovalConfirm(null);
                  if (nextTab) switchTab(nextTab);
                }
              }}
            >
              {busy ? "Salvando…" : "Confirmar e salvar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <dialog
        ref={footerFullPreviewDialogRef}
        className={
          "footer-full-preview-dialog" +
          (footerFullPreviewDevice === "mobile"
            ? " footer-full-preview-dialog-mobile"
            : " footer-full-preview-dialog-desktop")
        }
        aria-labelledby={footerFullPreviewTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
        onClose={(event) => {
          event.currentTarget.returnValue = "";
          setFooterFullPreviewDevice(null);
        }}
      >
        {footerFullPreviewDevice && (
          <div className="footer-full-preview-shell">
            <div className="footer-full-preview-bar">
              <div className="footer-full-preview-heading">
                <h1 id={footerFullPreviewTitleId}>
                  {footerFullPreviewDevice === "mobile"
                    ? "Prévia em tamanho real — Celular"
                    : "Prévia em tamanho real — Computador"}
                </h1>
                <p>
                  {footerLogoPreview
                    ? `Tamanho ${settings.footer_logo_size}% · Horizontal ${settings.footer_logo_position_x}% · Vertical ${settings.footer_logo_position_y}%`
                    : "Sem imagem cadastrada no rodapé"}
                </p>
              </div>
              <form method="dialog">
                <button
                  type="submit"
                  value="close"
                  autoFocus
                  className="footer-full-preview-close"
                >
                  <X size={16} aria-hidden="true" />
                  Fechar
                </button>
              </form>
            </div>
            <div className="footer-full-preview-site">
              {footerFullPreviewDevice === "mobile" ? (
                <div className="footer-live-preview footer-live-preview-mobile">
                  <div
                    className={
                      "footer-live-top" +
                      (!footerLogoPreview ? " is-without-logo" : "")
                    }
                  >
                    <p className="footer-live-copyright">
                      © {new Date().getFullYear()} {settings.site_name}
                    </p>
                    <div className="footer-live-links">
                      {instagramHref && (
                        <span className="footer-live-link">
                          <img
                            src={instagramLogo.src}
                            alt=""
                            aria-hidden="true"
                            width={19}
                            height={19}
                          />
                          {instagramUser && <span>@{instagramUser}</span>}
                        </span>
                      )}
                      <span className="footer-live-link">
                        <img
                          src={whatsappLogo.src}
                          alt=""
                          aria-hidden="true"
                          width={19}
                          height={19}
                        />
                        <span>{whatsappLabel || "WhatsApp"}</span>
                      </span>
                    </div>
                  </div>
                  {footerLogoPreview && (
                    <div
                      className={
                        "footer-admin-preview-stage footer-live-brand" +
                        (draggingFooterLogo ? " is-dragging" : "")
                      }
                      style={
                        {
                          "--footer-logo-scale": settings.footer_logo_size / 100,
                          "--footer-pos-x": `${settings.footer_logo_position_x}%`,
                          "--footer-pos-y": settings.footer_logo_position_y,
                        } as CSSProperties
                      }
                    >
                      <span
                        className={
                          "footer-admin-preview-logo" +
                          (draggingFooterLogo ? " is-dragging" : "") +
                          (isLocalPreview || disabled ? " is-readonly" : "")
                        }
                        onPointerDown={startFooterLogoDrag}
                        onPointerMove={moveFooterLogo}
                        onPointerUp={stopFooterLogoDrag}
                        onPointerCancel={stopFooterLogoDrag}
                      >
                        {usingDefaultFooterLogo ? (
                          <img
                            src={defaultFooterLogo.src}
                            srcSet={defaultFooterLogo.srcSet}
                            sizes="390px"
                            alt=""
                            width={defaultFooterLogo.width}
                            height={defaultFooterLogo.height}
                            draggable={false}
                            className="footer-brand-default-image"
                          />
                        ) : (
                          <MediaImage
                            src={footerLogoPreview}
                            alt=""
                            width={footerLogoDimensions?.width}
                            height={footerLogoDimensions?.height}
                            sizes="390px"
                            draggable={false}
                            showStatusText={false}
                          />
                        )}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="site-footer">
                  <div className="footer-top">
                    <p className="footer-copyright">
                      © {new Date().getFullYear()} {settings.site_name}
                    </p>
                    <div className="footer-links">
                      {instagramHref && (
                        <span className="footer-link">
                          <img
                            src={instagramLogo.src}
                            alt=""
                            aria-hidden="true"
                            width={19}
                            height={19}
                          />
                          {instagramUser && <span>@{instagramUser}</span>}
                        </span>
                      )}
                      <span className="footer-link footer-whatsapp">
                        <img
                          src={whatsappLogo.src}
                          alt=""
                          aria-hidden="true"
                          width={19}
                          height={19}
                        />
                        <span>{whatsappLabel || "WhatsApp"}</span>
                      </span>
                    </div>
                  </div>
                  {footerLogoPreview && (
                    <div
                      className={
                        "footer-brand footer-full-preview-brand" +
                        (draggingFooterLogo ? " is-dragging" : "")
                      }
                      style={
                        {
                          "--footer-logo-scale": settings.footer_logo_size / 100,
                          "--footer-pos-x": `${settings.footer_logo_position_x}%`,
                          "--footer-pos-y": settings.footer_logo_position_y,
                        } as CSSProperties
                      }
                    >
                      <span
                        className={
                          "footer-brand-logo footer-admin-preview-logo" +
                          (draggingFooterLogo ? " is-dragging" : "") +
                          (isLocalPreview || disabled ? " is-readonly" : "")
                        }
                        onPointerDown={startFooterLogoDrag}
                        onPointerMove={moveFooterLogo}
                        onPointerUp={stopFooterLogoDrag}
                        onPointerCancel={stopFooterLogoDrag}
                      >
                        {usingDefaultFooterLogo ? (
                          <img
                            src={defaultFooterLogo.src}
                            srcSet={defaultFooterLogo.srcSet}
                            sizes="(max-width: 700px) 92vw, min(92vw, 1360px)"
                            alt=""
                            width={defaultFooterLogo.width}
                            height={defaultFooterLogo.height}
                            draggable={false}
                            className="footer-brand-default-image"
                          />
                        ) : (
                          <MediaImage
                            src={footerLogoPreview}
                            alt=""
                            width={footerLogoDimensions?.width}
                            height={footerLogoDimensions?.height}
                            sizes="(max-width: 700px) 92vw, min(92vw, 1360px)"
                            draggable={false}
                            showStatusText={false}
                          />
                        )}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
