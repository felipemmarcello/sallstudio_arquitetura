import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type RefObject } from "react";
import { subscribeImage, type ImageSource } from "@/lib/api/images";
import type { UpscaleRequest, UpscaleResult } from "@/lib/image-upscale.worker";
import type { MediaSource } from "@/lib/types";

type ImageFit = "cover" | "contain";

type MediaImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src?: string;
  responsive?: boolean;
  upscaleFit?: ImageFit;
  fallback?: string;
  showStatusText?: boolean;
  preferMediaAlt?: boolean;
  onReadyChange?: (ready: boolean) => void;
  onSettled?: () => void;
};

type UpscaleCallback = (bitmap?: ImageBitmap) => void;

let sharedUpscaleWorker: Worker | null = null;
let sharedUpscaleUsers = 0;
let nextUpscaleJobId = 1;
const upscaleCallbacks = new Map<number, UpscaleCallback>();

function retainUpscaleWorker() {
  sharedUpscaleUsers++;
  return () => {
    sharedUpscaleUsers = Math.max(0, sharedUpscaleUsers - 1);
    if (sharedUpscaleUsers === 0 && sharedUpscaleWorker) {
      sharedUpscaleWorker.terminate();
      sharedUpscaleWorker = null;
      upscaleCallbacks.clear();
    }
  };
}

function getSharedUpscaleWorker(): Worker {
  if (!sharedUpscaleWorker) {
    sharedUpscaleWorker = new Worker(
      new URL("../lib/image-upscale.worker.ts", import.meta.url),
      { type: "module" },
    );
    sharedUpscaleWorker.onmessage = ({ data }: MessageEvent<UpscaleResult>) => {
      const callback = upscaleCallbacks.get(data.id);
      upscaleCallbacks.delete(data.id);
      if (callback) {
        callback(data.bitmap);
      } else {
        data.bitmap?.close();
      }
    };
    sharedUpscaleWorker.onerror = () => {
      upscaleCallbacks.clear();
      sharedUpscaleWorker?.terminate();
      sharedUpscaleWorker = null;
    };
  }
  return sharedUpscaleWorker;
}

function UpscaledImage({ imageRef, fit }: { imageRef: RefObject<HTMLImageElement | null>; fit: ImageFit }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!image || !canvas || !window.ResizeObserver) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const releaseWorker = retainUpscaleWorker();
    let requestToken = 0;
    let activeJobId: number | null = null;
    let timer: number | undefined;

    const cancelEnhancement = () => {
      window.clearTimeout(timer);
      requestToken++;
      if (activeJobId !== null) {
        upscaleCallbacks.delete(activeJobId);
        activeJobId = null;
      }
    };

    const enhance = async (token: number, width: number, height: number, scale: number) => {
      const saveData = Boolean(
        (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
      );
      if (saveData || !window.OffscreenCanvas || !window.createImageBitmap || !window.Worker) return;
      let source: ImageBitmap | undefined;
      try {
        const worker = getSharedUpscaleWorker();
        source = await createImageBitmap(image);
        if (token !== requestToken) return;
        const jobId = nextUpscaleJobId++;
        activeJobId = jobId;
        upscaleCallbacks.set(jobId, (bitmap) => {
          try {
            if (activeJobId === jobId) activeJobId = null;
            if (bitmap && token === requestToken && !canvas.hidden) {
              context.clearRect(0, 0, canvas.width, canvas.height);
              context.drawImage(bitmap, 0, 0);
            }
          } finally {
            bitmap?.close();
          }
        });
        worker.postMessage({ id: jobId, source, width, height, scale } satisfies UpscaleRequest, [source]);
        source = undefined;
      } catch {
        // The canvas already displays the regular high-quality scaled image.
      } finally {
        source?.close();
      }
    };

    const draw = () => {
      if (context.isContextLost?.()) return;
      const density = window.devicePixelRatio || 1;
      const pixelWidth = image.clientWidth * density;
      const pixelHeight = image.clientHeight * density;
      if (!pixelWidth || !pixelHeight) return;

      // Bound the working canvas (~2.1 MP on compact/touch screens, ~4K on desktop).
      const compactDevice =
        window.matchMedia?.("(max-width: 700px), (pointer: coarse)").matches ?? false;
      const maxSide = compactDevice ? 2048 : 4096;
      const maxPixels = compactDevice ? 2_073_600 : 8_294_400;
      const limit = Math.min(
        1,
        maxSide / Math.max(pixelWidth, pixelHeight),
        Math.sqrt(maxPixels / (pixelWidth * pixelHeight)),
      );
      const width = Math.max(1, Math.round(pixelWidth * limit));
      const height = Math.max(1, Math.round(pixelHeight * limit));
      const fitScale = fit === "cover" ? Math.max : Math.min;
      const scale = fitScale(width / image.naturalWidth, height / image.naturalHeight);
      if (scale <= 1) {
        cancelEnhancement();
        canvas.hidden = true;
        canvas.width = canvas.height = 0;
        return;
      }
      if (!canvas.hidden && canvas.width === width && canvas.height === height) return;

      canvas.width = width;
      canvas.height = height;
      context.imageSmoothingQuality = "high";
      const imageWidth = image.naturalWidth * scale;
      const imageHeight = image.naturalHeight * scale;
      context.drawImage(image, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
      canvas.hidden = false;

      cancelEnhancement();
      const token = requestToken;
      timer = window.setTimeout(() => void enhance(token, width, height, scale), 100);
    };

    const observer = new ResizeObserver(draw);
    observer.observe(image, "devicePixelContentBoxSize" in ResizeObserverEntry.prototype ? { box: "device-pixel-content-box" } : undefined);
    window.addEventListener("resize", draw);
    const showOriginal = () => {
      cancelEnhancement();
      canvas.hidden = true;
    };
    canvas.addEventListener("contextlost", showOriginal);
    canvas.addEventListener("contextrestored", draw);
    return () => {
      cancelEnhancement();
      releaseWorker();
      observer.disconnect();
      window.removeEventListener("resize", draw);
      canvas.removeEventListener("contextlost", showOriginal);
      canvas.removeEventListener("contextrestored", draw);
    };
  }, [imageRef, fit]);

  return <canvas ref={canvasRef} className="image-upscale" aria-hidden="true" hidden />;
}

// Each source has a separate frame: a late load/decode cannot reveal a replacement.
function ImageFrame({ source, visible, observe, fallback = "Imagem indisponível", showStatusText = true, preferMediaAlt,
  onReadyChange, onSettled, upscaleFit, ...props }: MediaImageProps & {
    source: ImageSource;
    visible: boolean;
    observe: (element: HTMLSpanElement | null) => void;
  }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [originalOnly, setOriginalOnly] = useState(false);
  const [slow, setSlow] = useState(false);
  const element = useRef<HTMLImageElement>(null);
  const { className, style, onLoad, onError, width, height, alt, ...attributes } = props;
  const label = (preferMediaAlt ? source.alt || alt : alt) || "";
  const failed = state === "error" || source.status === "error" || source.status === "unavailable";
  const ready = state === "ready" && !failed;
  const reportReady = useEffectEvent((value: boolean) => onReadyChange?.(value));
  const reportSettled = useEffectEvent(() => onSettled?.());
  useEffect(() => {
    reportReady(ready);
    return () => reportReady(false);
  }, [ready]);
  useEffect(() => {
    if (ready || failed) reportSettled();
  }, [ready, failed]);
  useEffect(() => {
    if (!visible || ready || failed) return;
    const timer = window.setTimeout(() => setSlow(true), 20000);
    return () => window.clearTimeout(timer);
  }, [visible, ready, failed]);
  const frameStyle = {
    "--image-ratio": `${Number(width) || source.width || 4} / ${Number(height) || source.height || 3}`,
    "--image-aspect": (Number(width) || source.width || 4) / (Number(height) || source.height || 3),
    ...style,
  } as CSSProperties;
  return (
    <span ref={observe} className={`image-frame ${className || ""}`} style={frameStyle}
      data-image-state={failed ? "error" : ready ? "ready" : slow ? "slow" : "loading"}
      aria-busy={visible && !ready && !failed}>
      {!ready && <span className="image-placeholder" role={failed || slow ? "img" : undefined}
        aria-label={failed ? `${fallback}${label && label !== fallback ? `: ${label}` : ""}` : slow ? "A imagem está demorando para carregar" : undefined}
        aria-hidden={!failed && !slow ? true : undefined}>
        {visible && !failed && <span className="image-spinner" aria-hidden="true" />}
        {showStatusText && (failed || slow) && <span>{failed ? fallback : "A imagem está demorando para carregar"}</span>}
      </span>}
      {ready && upscaleFit && <UpscaledImage imageRef={element} fit={upscaleFit} />}
      {source.src && !failed && <img {...attributes} ref={element} alt={label} decoding={props.decoding || "async"}
        width={width || source.width} height={height || source.height}
        src={source.src} srcSet={originalOnly ? undefined : source.srcSet}
        sizes={props.sizes || (source.srcSet ? "100vw" : undefined)}
        onLoad={async (event) => {
          const image = event.currentTarget;
          const loadedEvent = { ...event, currentTarget: image, target: image };
          try { await image.decode?.(); } catch { /* A successful load remains valid if decode is unsupported. */ }
          if (element.current !== image || !image.naturalWidth) return;
          setState("ready");
          onLoad?.(loadedEvent);
        }}
        onError={(event) => {
          if (source.srcSet && !originalOnly) {
            setOriginalOnly(true);
            setState("loading");
          } else {
            setState("error");
            onError?.(event);
          }
        }} />}
    </span>
  );
}

export function MediaImage({ src, media, sizes, responsive = true, pending = false, ...props }: Omit<MediaImageProps, "sizes"> & {
  media?: MediaSource;
  pending?: boolean;
  sizes?: string | ((source: ImageSource) => string);
}) {
  const mediaId = !media && typeof src === "string" && src.startsWith("media:") ? src.slice(6) : null;
  const [resolved, setResolved] = useState<ImageSource & { id?: string }>({ status: "loading" });
  const [visible, setVisible] = useState(props.loading !== "lazy");
  const [frame, setFrame] = useState<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (visible || !frame) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "600px" });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [visible, frame]);
  useEffect(() => {
    if (!mediaId || !visible) return;
    return subscribeImage(mediaId, (source) => setResolved({ id: mediaId, ...source }));
  }, [mediaId, visible]);
  const source: ImageSource = media
    ? { ...media, status: "ready" }
    : mediaId
      ? resolved.id === mediaId ? resolved : { status: "loading" }
      : { status: pending ? "loading" : src ? "ready" : "unavailable", src, srcSet: props.srcSet };
  const responsiveSource = { ...source, srcSet: responsive ? source.srcSet : undefined };
  return <ImageFrame key={`${mediaId || src}:${source.status}:${source.src}:${responsiveSource.srcSet}`}
    {...props} source={responsiveSource} visible={visible} observe={setFrame}
    sizes={typeof sizes === "function" ? sizes(source) : sizes}
    loading={mediaId ? "eager" : props.loading} />;
}
