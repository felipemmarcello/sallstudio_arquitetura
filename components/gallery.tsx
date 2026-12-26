import { MediaImage } from "@/components/media-image";
import { useGalleryOriginals } from "@/components/gallery-originals";
import { useImageLoading } from "@/components/image-loading";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { type Media, mediaUrl } from "@/lib/types";

const standardAspect = 4 / 3;
const wideAspect = 16 / 9;
const galleryAspects = [standardAspect, 1, standardAspect, wideAspect, 1, standardAspect];

function thumbnailOpacity(distance: number) {
  if (distance === 0) return 1;
  return Math.max(0.28, Number((1 - 0.1 * distance - 0.004 * distance * distance).toFixed(3)));
}

function thumbnailBrightness(distance: number) {
  if (distance === 0) return 1;
  return Math.max(0.62, Number((1 - 0.07 * distance).toFixed(2)));
}

function galleryImageSizes(image: Media, tileAspect: number, single: boolean) {
  const sourceAspect = image.width / image.height;
  // The image can extend past the sides of the tile when object-fit: cover crops it.
  const crop = Math.max(1, sourceAspect / tileAspect);
  const mobileCrop = Math.max(1, sourceAspect / standardAspect);
  const mobile = (88 * mobileCrop).toFixed(2);
  const tablet = ((single ? 90 : 46) * crop).toFixed(2);
  const desktop = ((single ? 90 : 31) * crop).toFixed(2);
  const desktopMax = ((single ? 1713 : 566) * crop).toFixed(2);
  return `(max-width: 700px) ${mobile}vw, (max-width: 1000px) ${tablet}vw, min(${desktop}vw, ${desktopMax}px)`;
}

export function Gallery({ images, title, progressiveLoading = false, coverId }: {
  images: Media[];
  title: string;
  progressiveLoading?: boolean;
  coverId?: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hinted, setHinted] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [thumbnails, setThumbnails] = useState<HTMLDivElement | null>(null);
  const activeThumbnail = useRef<HTMLButtonElement>(null);
  const imageIds = useMemo(() => progressiveLoading ? images.map(({ id }) => id) : null, [images, progressiveLoading]);
  const { container, loads, finish, visibleIds } = useImageLoading(imageIds, "visible", progressiveLoading);
  const single = images.length === 1;
  const selected = images.findIndex(({ id }) => id === selectedId);
  const selectedImage = images[selected];
  const originals = useGalleryOriginals(images, progressiveLoading, selected, hinted, visibleIds,
    [...loads.values()].includes("high"));
  const original = selectedImage ? originals.get(selectedImage.id) : undefined;
  const waitingForOriginal = progressiveLoading && original === undefined;
  const clearHint = (id: string) => setHinted((current) => current === id ? null : current);
  const move = (delta: number) => {
    if (selected < 0 || single) return;
    const next = (selected + delta + images.length) % images.length;
    if (thumbnails?.contains(document.activeElement)) {
      thumbnails.querySelectorAll("button")[next]?.focus({ preventScroll: true });
    }
    setSelectedId(images[next].id);
  };

  useLayoutEffect(() => {
    const button = activeThumbnail.current;
    if (!thumbnails || !button) return;
    const center = () => {
      thumbnails.scrollLeft = button.offsetLeft - (thumbnails.clientWidth - button.offsetWidth) / 2;
    };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(thumbnails);
    return () => observer.disconnect();
  }, [thumbnails, selectedImage, images.length]);
  return (
    <>
      <div className="project-gallery" ref={container}>
        {images.map((image, i) => {
          const aspect = single ? wideAspect : galleryAspects[i % galleryAspects.length];
          const load = loads.get(image.id);
          return (
            <button
              key={image.id}
              type="button"
              className="gallery-image"
              style={{ "--gallery-tile-aspect": aspect } as CSSProperties}
              data-project-cover={image.id === coverId ? image.id : undefined}
              onClick={() => setSelectedId(image.id)}
              onPointerEnter={progressiveLoading ? (event) => {
                if (event.pointerType === "mouse") setHinted(image.id);
              } : undefined}
              onPointerLeave={progressiveLoading ? () => clearHint(image.id) : undefined}
              onFocus={progressiveLoading ? () => setHinted(image.id) : undefined}
              onBlur={progressiveLoading ? () => clearHint(image.id) : undefined}
              aria-label={"Ampliar imagem " + (i + 1) + " de " + title}
            >
              {(!progressiveLoading || load) && <MediaImage
                src={mediaUrl(image.id)}
                media={image.source}
                alt={image.alt || title}
                width={image.width}
                height={image.height}
                loading={progressiveLoading ? "eager" : "lazy"}
                fetchPriority={load === "done" ? undefined : load}
                onSettled={progressiveLoading ? () => finish(image.id) : undefined}
                sizes={galleryImageSizes(image, aspect, single)}
              />}
            </button>
          );
        })}
      </div>
      <Dialog
        open={selectedImage !== undefined}
        onOpenChange={(open) => !open && setSelectedId(null)}
      >
        <DialogContent
          className="lightbox"
          overlayClassName="backdrop-blur-xs"
          showCloseButton={false}
          onKeyDown={(e) => {
            if (single || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            move(e.key === "ArrowLeft" ? -1 : 1);
          }}
        >
          <DialogTitle className="sr-only">{title} — galeria</DialogTitle>
          <DialogDescription className="sr-only">
            {single ? "Escape fecha a imagem." : "Use as setas, as miniaturas ou deslize para navegar. Escape fecha a imagem."}
          </DialogDescription>
          <DialogClose
            className="lightbox-close icon-button"
            aria-label="Fechar imagem"
          >
            <X aria-hidden="true" />
          </DialogClose>
          {selectedImage && (
            <>
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    className="lightbox-nav lightbox-prev"
                    onClick={() => move(-1)}
                    aria-label="Imagem anterior"
                  >
                    <ChevronLeft size={32} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lightbox-nav lightbox-next"
                    onClick={() => move(1)}
                    aria-label="Próxima imagem"
                  >
                    <ChevronRight size={32} aria-hidden="true" />
                  </button>
                </>
              )}
              <div className="lightbox-stage">
                <MediaImage
                  src={waitingForOriginal ? undefined : original ?? mediaUrl(selectedImage.id)}
                  media={waitingForOriginal || original ? undefined : selectedImage.source}
                  pending={waitingForOriginal}
                  alt={selectedImage.alt || title}
                  width={selectedImage.width}
                  height={selectedImage.height}
                  loading="eager"
                  fetchPriority="high"
                  responsive={false}
                  upscaleFit="contain"
                  onTouchStart={(e) => {
                    if (e.touches.length !== 1) {
                      touchStart.current = null;
                      return;
                    }
                    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                  }}
                  onTouchMove={(e) => {
                    if (e.touches.length > 1) touchStart.current = null;
                  }}
                  onTouchCancel={() => {
                    touchStart.current = null;
                  }}
                  onTouchEnd={(e) => {
                    const start = touchStart.current;
                    touchStart.current = null;
                    if (!start || e.touches.length > 0 || e.changedTouches.length !== 1) return;
                    const deltaX = e.changedTouches[0].clientX - start.x;
                    const deltaY = e.changedTouches[0].clientY - start.y;
                    if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) {
                      move(deltaX > 0 ? -1 : 1);
                    }
                  }}
                />
                {!single && (
                  <div className="lightbox-thumbnails" ref={setThumbnails} role="group" aria-label="Miniaturas da galeria">
                    {images.map((image, index) => (
                      <button
                        key={image.id}
                        type="button"
                        ref={index === selected ? activeThumbnail : undefined}
                        aria-current={index === selected ? "true" : undefined}
                        aria-label={`Imagem ${index + 1} de ${images.length}${image.alt ? ` — ${image.alt}` : ""}`}
                        tabIndex={index === selected ? 0 : -1}
                        style={{
                          "--thumbnail-aspect": image.width && image.height ? image.width / image.height : standardAspect,
                          "--thumbnail-opacity": thumbnailOpacity(Math.abs(index - selected)),
                          "--thumbnail-brightness": thumbnailBrightness(Math.abs(index - selected)),
                        } as CSSProperties}
                        onClick={() => setSelectedId(image.id)}
                      >
                        <MediaImage
                          src={mediaUrl(image.id)}
                          media={image.source}
                          alt=""
                          sizes="100px"
                          loading="lazy"
                          fetchPriority="low"
                          showStatusText={false}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="sr-only" aria-live="polite">
                Imagem {selected + 1} de {images.length}
              </span>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
