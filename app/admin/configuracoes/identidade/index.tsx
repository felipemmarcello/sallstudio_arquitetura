import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Eye, Monitor, Smartphone, Upload } from "lucide-react";
import defaultFooterLogo from "@/components/images/logo/sallstudio-claro.png?footer-logo";
import instagramLogo from "@/components/images/contatos/instagram.png?social-icon";
import whatsappLogo from "@/components/images/contatos/whatsapp.png?social-icon";
import { MediaImage } from "@/components/media-image";
import { formatWhatsApp, safeInstagramUrl } from "@/lib/contact";
import { faviconUrl, type SiteImageKind, type SiteSettings } from "@/lib/types";

type Dimensions = { width: number; height: number };

const DESKTOP_VIEWPORT_WIDTH = 1536;
const MOBILE_VIEWPORT_WIDTH = 390;

interface IdentityTabProps {
  settings: SiteSettings;
  update: <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => void;
  busy: boolean;
  imageSource: (kind: SiteImageKind, id: string | null) => string | null;
  selectImage: (file: File | undefined, kind: SiteImageKind) => void;
  removeImageControl: (kind: SiteImageKind, id: string | null) => ReactNode;
  projectCardLogoPreview: string | null;
  projectLogoDimensions?: Dimensions;
  projectPreviewImage?: string | null;
  projectPreviewRef: RefObject<HTMLDivElement | null>;
  draggingLogo: boolean;
  startProjectLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  moveProjectLogo: (event: PointerEvent<HTMLSpanElement>) => void;
  stopProjectLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  footerLogoDimensions?: Dimensions;
  draggingFooterLogo: boolean;
  startFooterLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  moveFooterLogo: (event: PointerEvent<HTMLSpanElement>) => void;
  stopFooterLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  onOpenFooterFullPreview: (device: "desktop" | "mobile") => void;
  hidden: boolean;
}

function sliderStyle(value: number, min: number, max: number): CSSProperties {
  return {
    "--slider-progress": `${((value - min) / (max - min)) * 100}%`,
  } as CSSProperties;
}

interface FooterDevicePreviewProps {
  device: "desktop" | "mobile";
  siteName: string;
  instagramHref: string;
  instagramUser?: string;
  whatsappLabel: string;
  footerLogoPreview: string | null;
  usingDefaultFooterLogo: boolean;
  footerLogoDimensions?: Dimensions;
  footerLogoSize: number;
  footerLogoPositionX: number;
  footerLogoPositionY: number;
  draggingFooterLogo: boolean;
  startFooterLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  moveFooterLogo: (event: PointerEvent<HTMLSpanElement>) => void;
  stopFooterLogoDrag: (event: PointerEvent<HTMLSpanElement>) => void;
  onExpand?: () => void;
}

function FooterDevicePreview({
  device,
  siteName,
  instagramHref,
  instagramUser,
  whatsappLabel,
  footerLogoPreview,
  usingDefaultFooterLogo,
  footerLogoDimensions,
  footerLogoSize,
  footerLogoPositionX,
  footerLogoPositionY,
  draggingFooterLogo,
  startFooterLogoDrag,
  moveFooterLogo,
  stopFooterLogoDrag,
  onExpand,
}: FooterDevicePreviewProps) {
  const isDesktop = device === "desktop";
  const virtualWidth = isDesktop ? DESKTOP_VIEWPORT_WIDTH : MOBILE_VIEWPORT_WIDTH;
  const year = new Date().getFullYear();
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<{ scale: number; height: number }>(() => ({
    scale: isDesktop ? 0.45 : 276 / MOBILE_VIEWPORT_WIDTH,
    height: isDesktop ? 130 : 120,
  }));

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;

    const measure = () => {
      const availableWidth = viewport.clientWidth;
      const contentHeight = canvas.offsetHeight;
      if (!availableWidth || !contentHeight) return;
      const scale = availableWidth / virtualWidth;
      const height = Math.max(1, Math.round(contentHeight * scale));
      setMetrics((current) =>
        Math.abs(current.scale - scale) < 0.0005 && current.height === height
          ? current
          : { scale, height },
      );
    };

    measure();
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [
    virtualWidth,
    footerLogoPreview,
    footerLogoSize,
    footerLogoPositionY,
    instagramHref,
    whatsappLabel,
    siteName,
  ]);

  return (
    <div className={`footer-device-card footer-device-card-${device}`}>
      <div className="footer-device-header">
        <div className="footer-device-label">
          {isDesktop ? (
            <Monitor size={14} aria-hidden="true" />
          ) : (
            <Smartphone size={14} aria-hidden="true" />
          )}
          <span>{isDesktop ? "Computador" : "Celular"}</span>
        </div>
        {onExpand && (
          <button
            type="button"
            className="footer-preview-expand-button"
            onClick={onExpand}
            aria-label={
              isDesktop
                ? "Visualizar rodapé do computador em tamanho real"
                : "Visualizar rodapé do celular em tamanho real"
            }
            title="Visualizar em tamanho real"
          >
            <Eye size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        ref={viewportRef}
        className="footer-device-viewport"
        style={{ height: `${metrics.height}px` }}
        aria-label={
          isDesktop
            ? "Prévia do rodapé no computador"
            : "Prévia do rodapé no celular"
        }
      >
        <div
          ref={canvasRef}
          className={`footer-device-canvas footer-device-canvas-${device}`}
          style={{
            width: `${virtualWidth}px`,
            transform: `scale(${metrics.scale})`,
          }}
        >
          <div
            className={`footer-live-preview footer-live-preview-${device}`}
          >
            <div
              className={
                "footer-live-top" +
                (!footerLogoPreview ? " is-without-logo" : "")
              }
              aria-hidden="true"
            >
              <p className="footer-live-copyright">
                © {year} {siteName}
              </p>
              <div className="footer-live-links">
                {instagramHref && (
                  <span className="footer-live-link">
                    <img
                      src={instagramLogo.src}
                      alt=""
                      width={19}
                      height={19}
                      draggable={false}
                    />
                    {instagramUser && <span>@{instagramUser}</span>}
                  </span>
                )}
                <span className="footer-live-link">
                  <img
                    src={whatsappLogo.src}
                    alt=""
                    width={19}
                    height={19}
                    draggable={false}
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
                    "--footer-logo-scale": footerLogoSize / 100,
                    "--footer-pos-x": `${footerLogoPositionX}%`,
                    "--footer-pos-y": footerLogoPositionY,
                  } as CSSProperties
                }
              >
                <span
                  className={
                    "footer-admin-preview-logo" +
                    (draggingFooterLogo ? " is-dragging" : "")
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
                      sizes={isDesktop ? "(max-width: 700px) 90vw, 560px" : "280px"}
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
                      draggable={false}
                      showStatusText={false}
                    />
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function IdentityTab({
  settings,
  update,
  busy,
  imageSource,
  selectImage,
  removeImageControl,
  projectCardLogoPreview,
  projectLogoDimensions,
  projectPreviewImage,
  projectPreviewRef,
  draggingLogo,
  startProjectLogoDrag,
  moveProjectLogo,
  stopProjectLogoDrag,
  footerLogoDimensions,
  draggingFooterLogo,
  startFooterLogoDrag,
  moveFooterLogo,
  stopFooterLogoDrag,
  onOpenFooterFullPreview,
  hidden,
}: IdentityTabProps) {
  const projectCardLogo = imageSource("project_card_logo", settings.project_card_logo_id);
  const customFooterLogo = imageSource("footer_logo", settings.footer_logo_id);
  const usingDefaultFooterLogo = !customFooterLogo && settings.footer_logo_visible;
  const footerLogoPreview =
    customFooterLogo ?? (usingDefaultFooterLogo ? defaultFooterLogo.src : null);
  const instagramHref = safeInstagramUrl(settings.instagram);
  const instagramUser = instagramHref.match(
    /^https:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i,
  )?.[1];
  const whatsappLabel = formatWhatsApp(settings.whatsapp);

  return (
    <section
      className="editor-section"
      role="tabpanel"
      id="settings-panel-identidade"
      aria-labelledby="settings-tab-identidade"
      hidden={hidden}
    >
      <h2>Identidade</h2>
      <div className="project-card-editor">
        <div className="settings-images identity-settings-images">
          <div>
            <h3>Ícone da aba do navegador</h3>
            <div className="favicon-preview">
              <MediaImage
                src={imageSource("favicon", settings.favicon_id) ?? faviconUrl(settings)}
                alt="Prévia do ícone da aba do navegador"
                width={48}
                height={48}
              />
              <span>{settings.site_name}</span>
            </div>
            <div className="image-upload-actions">
              <label
                className={"upload-control" + (busy ? " is-disabled" : "")}
                htmlFor="favicon-upload"
              >
                <Upload size={16} aria-hidden="true" />
                Escolher ícone
                <input
                  id="favicon-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    selectImage(e.target.files?.[0], "favicon");
                    e.target.value = "";
                  }}
                />
              </label>
              {removeImageControl("favicon", settings.favicon_id)}
            </div>
          </div>
          <div className="project-card-editor-upload">
            <h3>Logo dos cards de projetos</h3>
            <div className="logo-preview">
              {projectCardLogo ? (
                <MediaImage
                  src={projectCardLogo}
                  alt="Logo exibido nos cards de projetos"
                  width={projectLogoDimensions?.width ?? 200}
                  height={projectLogoDimensions?.height ?? 110}
                />
              ) : (
                <span>nenhum logo cadastrado</span>
              )}
            </div>
            <div className="image-upload-actions">
              <label
                className={"upload-control" + (busy ? " is-disabled" : "")}
                htmlFor="project-card-logo-upload"
              >
                <Upload size={16} aria-hidden="true" />
                {projectCardLogo ? "Trocar logo" : "Escolher logo"}
                <input
                  id="project-card-logo-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    selectImage(e.target.files?.[0], "project_card_logo");
                    e.target.value = "";
                  }}
                />
              </label>
              {removeImageControl("project_card_logo", settings.project_card_logo_id)}
            </div>
          </div>
          <div className="project-card-admin-column">
            <div
              className="project-card-admin-preview"
              aria-label="Prévia do logo no card de projeto"
              ref={projectPreviewRef}
            >
              {projectPreviewImage && (
                <MediaImage
                  className="project-card-admin-preview-image"
                  src={projectPreviewImage}
                  alt=""
                />
              )}
              <div className="project-card-admin-preview-overlay">
                <span className="project-card-admin-preview-title">Projeto</span>
                {projectCardLogoPreview ? (
                  <span
                    className={
                      "project-card-admin-preview-logo" +
                      (draggingLogo ? " is-dragging" : "")
                    }
                    style={{
                      width: `${settings.project_card_logo_size}%`,
                      left: `${settings.project_card_logo_position_x}%`,
                      top: `${settings.project_card_logo_position_y}%`,
                    }}
                    onPointerDown={startProjectLogoDrag}
                    onPointerMove={moveProjectLogo}
                    onPointerUp={stopProjectLogoDrag}
                    onPointerCancel={stopProjectLogoDrag}
                  >
                    <MediaImage
                      src={projectCardLogoPreview}
                      alt=""
                      width={projectLogoDimensions?.width}
                      height={projectLogoDimensions?.height}
                      draggable={false}
                    />
                  </span>
                ) : (
                  <span className="project-card-admin-preview-placeholder">
                    O logo aparecerá aqui
                  </span>
                )}
                <span className="project-card-admin-preview-details">
                  Sorocaba/SP<br />2024
                </span>
              </div>
            </div>
            <div className="project-card-editor-controls">
              <div className="project-card-size-control">
                <label htmlFor="project-card-logo-size">
                  Tamanho do logo no card
                </label>
                <div className="project-card-size-value">
                  <input
                    id="project-card-logo-size"
                    type="range"
                    min={40}
                    max={200}
                    step={5}
                    disabled={busy}
                    value={settings.project_card_logo_size}
                    aria-valuetext={`${settings.project_card_logo_size}%`}
                    style={sliderStyle(settings.project_card_logo_size, 40, 200)}
                    onChange={(e) =>
                      update("project_card_logo_size", Number(e.target.value))
                    }
                  />
                  <output htmlFor="project-card-logo-size">
                    {settings.project_card_logo_size}%
                  </output>
                </div>
              </div>
              <div className="project-card-position-controls">
                <label htmlFor="project-card-logo-position-x">
                  Posição horizontal
                </label>
                <div className="project-card-position-value">
                  <input
                    id="project-card-logo-position-x"
                    type="range"
                    min={0}
                    max={100}
                    disabled={busy}
                    value={settings.project_card_logo_position_x}
                    aria-valuetext={`${settings.project_card_logo_position_x}%`}
                    style={sliderStyle(settings.project_card_logo_position_x, 0, 100)}
                    onChange={(e) =>
                      update("project_card_logo_position_x", Number(e.target.value))
                    }
                  />
                  <output htmlFor="project-card-logo-position-x">
                    {settings.project_card_logo_position_x}%
                  </output>
                </div>
                <label htmlFor="project-card-logo-position-y">
                  Posição vertical
                </label>
                <div className="project-card-position-value">
                  <input
                    id="project-card-logo-position-y"
                    type="range"
                    min={0}
                    max={100}
                    disabled={busy}
                    value={settings.project_card_logo_position_y}
                    aria-valuetext={`${settings.project_card_logo_position_y}%`}
                    style={sliderStyle(settings.project_card_logo_position_y, 0, 100)}
                    onChange={(e) =>
                      update("project_card_logo_position_y", Number(e.target.value))
                    }
                  />
                  <output htmlFor="project-card-logo-position-y">
                    {settings.project_card_logo_position_y}%
                  </output>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="identity-footer-editor">
          <div className="project-card-editor-upload">
            <h3>Imagem do rodapé</h3>
            <div
              className={
                "logo-preview footer-logo-preview" +
                (footerLogoPreview ? " has-image" : "")
              }
            >
              {footerLogoPreview ? (
                usingDefaultFooterLogo ? (
                  <img
                    src={defaultFooterLogo.src}
                    srcSet={defaultFooterLogo.srcSet}
                    sizes="260px"
                    alt="Imagem exibida no rodapé"
                    width={defaultFooterLogo.width}
                    height={defaultFooterLogo.height}
                    className="footer-logo-preview-default"
                  />
                ) : (
                  <MediaImage
                    src={footerLogoPreview}
                    alt="Imagem exibida no rodapé"
                    width={footerLogoDimensions?.width}
                    height={footerLogoDimensions?.height}
                    showStatusText={false}
                  />
                )
              ) : (
                <span>nenhuma imagem cadastrada</span>
              )}
            </div>
            <div className="image-upload-actions">
              <label
                className={"upload-control" + (busy ? " is-disabled" : "")}
                htmlFor="footer-logo-upload"
              >
                <Upload size={16} aria-hidden="true" />
                {footerLogoPreview ? "Trocar imagem" : "Escolher imagem"}
                <input
                  id="footer-logo-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    selectImage(e.target.files?.[0], "footer_logo");
                    e.target.value = "";
                  }}
                />
              </label>
              {removeImageControl("footer_logo", settings.footer_logo_id)}
            </div>
          </div>

          <div className="footer-admin-column">
            <div className="footer-device-previews">
              <FooterDevicePreview
                device="desktop"
                siteName={settings.site_name}
                instagramHref={instagramHref}
                instagramUser={instagramUser}
                whatsappLabel={whatsappLabel}
                footerLogoPreview={footerLogoPreview}
                usingDefaultFooterLogo={usingDefaultFooterLogo}
                footerLogoDimensions={footerLogoDimensions}
                footerLogoSize={settings.footer_logo_size}
                footerLogoPositionX={settings.footer_logo_position_x}
                footerLogoPositionY={settings.footer_logo_position_y}
                draggingFooterLogo={draggingFooterLogo}
                startFooterLogoDrag={startFooterLogoDrag}
                moveFooterLogo={moveFooterLogo}
                stopFooterLogoDrag={stopFooterLogoDrag}
                onExpand={() => onOpenFooterFullPreview("desktop")}
              />
              <FooterDevicePreview
                device="mobile"
                siteName={settings.site_name}
                instagramHref={instagramHref}
                instagramUser={instagramUser}
                whatsappLabel={whatsappLabel}
                footerLogoPreview={footerLogoPreview}
                usingDefaultFooterLogo={usingDefaultFooterLogo}
                footerLogoDimensions={footerLogoDimensions}
                footerLogoSize={settings.footer_logo_size}
                footerLogoPositionX={settings.footer_logo_position_x}
                footerLogoPositionY={settings.footer_logo_position_y}
                draggingFooterLogo={draggingFooterLogo}
                startFooterLogoDrag={startFooterLogoDrag}
                moveFooterLogo={moveFooterLogo}
                stopFooterLogoDrag={stopFooterLogoDrag}
                onExpand={() => onOpenFooterFullPreview("mobile")}
              />
            </div>
            <div className="project-card-editor-controls footer-editor-controls">
              <div className="project-card-size-control">
                <label htmlFor="footer-logo-size">
                  Tamanho da imagem no rodapé
                </label>
                <div className="project-card-size-value">
                  <input
                    id="footer-logo-size"
                    type="range"
                    min={10}
                    max={200}
                    step={5}
                    disabled={busy}
                    value={settings.footer_logo_size}
                    aria-valuetext={`${settings.footer_logo_size}%`}
                    style={sliderStyle(settings.footer_logo_size, 10, 200)}
                    onChange={(e) =>
                      update("footer_logo_size", Number(e.target.value))
                    }
                  />
                  <output htmlFor="footer-logo-size">
                    {settings.footer_logo_size}%
                  </output>
                </div>
              </div>
              <div className="project-card-position-controls">
                <label htmlFor="footer-logo-position-x">
                  Posição horizontal
                </label>
                <div className="project-card-position-value">
                  <input
                    id="footer-logo-position-x"
                    type="range"
                    min={0}
                    max={100}
                    disabled={busy}
                    value={settings.footer_logo_position_x}
                    aria-valuetext={`${settings.footer_logo_position_x}%`}
                    style={sliderStyle(settings.footer_logo_position_x, 0, 100)}
                    onChange={(e) =>
                      update("footer_logo_position_x", Number(e.target.value))
                    }
                  />
                  <output htmlFor="footer-logo-position-x">
                    {settings.footer_logo_position_x}%
                  </output>
                </div>
                <label htmlFor="footer-logo-position-y">
                  Posição vertical
                </label>
                <div className="project-card-position-value">
                  <input
                    id="footer-logo-position-y"
                    type="range"
                    min={0}
                    max={100}
                    disabled={busy}
                    value={settings.footer_logo_position_y}
                    aria-valuetext={`${settings.footer_logo_position_y}%`}
                    style={sliderStyle(settings.footer_logo_position_y, 0, 100)}
                    onChange={(e) =>
                      update("footer_logo_position_y", Number(e.target.value))
                    }
                  />
                  <output htmlFor="footer-logo-position-y">
                    {settings.footer_logo_position_y}%
                  </output>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
