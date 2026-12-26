export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

type Photo = {
  src: string;
  mediaId: string;
  width: number;
  height: number;
  rect: DOMRect;
};

export function isOnScreen(rect: DOMRect, top = 0) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > top &&
    rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

export function animateMotion(element: HTMLElement, frames: Keyframe[], duration: number, signal: AbortSignal) {
  if (signal.aborted || !element.animate) return;
  const animation = element.animate(frames, {
    duration,
    easing: "cubic-bezier(.22,.7,.2,1)",
    fill: "backwards",
  });
  const cancel = () => animation.cancel();
  const removeListener = () => signal.removeEventListener("abort", cancel);
  signal.addEventListener("abort", cancel, { once: true });
  void animation.finished.then(removeListener, removeListener);
  return animation;
}

export function captureProjectPhoto(cover: HTMLElement | null, top: number): Photo | undefined {
  const image = cover?.querySelector<HTMLImageElement>('.image-frame[data-image-state="ready"] > img');
  const mediaId = cover?.dataset.projectCover;
  if (!cover || !mediaId || !image?.currentSrc || !image.naturalWidth || !image.naturalHeight) return;
  const rect = cover.getBoundingClientRect();
  if (isOnScreen(rect, top)) return { src: image.currentSrc, mediaId, width: image.naturalWidth, height: image.naturalHeight, rect };
}

function photoBounds(photo: Photo, frame: DOMRect) {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const width = photo.width * scale;
  const height = photo.height * scale;
  const horizontalCrop = Math.max(0, (width - frame.width) / 2);
  const verticalCrop = Math.max(0, (height - frame.height) / 2);
  return {
    x: frame.x - horizontalCrop,
    y: frame.y - verticalCrop,
    width,
    height,
    // Keep the photo proportional as the visible crop changes between the card and the cover.
    clipPath: `inset(${100 * verticalCrop / height}% ${100 * horizontalCrop / width}%)`,
  };
}

export function animateProjectPhoto(photo: Photo, cover: HTMLElement, top: number, signal: AbortSignal) {
  if (signal.aborted || !cover.animate || cover.dataset.projectCover !== photo.mediaId) return false;
  const destination = cover.getBoundingClientRect();
  if (!isOnScreen(destination, top)) return false;

  const image = new Image();
  image.src = photo.src;
  image.alt = "";
  image.setAttribute("aria-hidden", "true");
  image.className = "project-cover-flight";
  const start = photoBounds(photo, photo.rect);
  const end = photoBounds(photo, destination);
  Object.assign(image.style, {
    left: `${end.x}px`,
    top: `${end.y}px`,
    width: `${end.width}px`,
    height: `${end.height}px`,
    clipPath: end.clipPath,
  });
  document.body.append(image);
  const flight = animateMotion(image, [
    { transform: `translate(${start.x - end.x}px, ${start.y - end.y}px) scale(${start.width / end.width})`, clipPath: start.clipPath },
    { transform: "none", clipPath: end.clipPath },
  ], 440, signal);
  if (!flight) {
    image.remove();
    return false;
  }

  const reveal = animateMotion(cover, [
    { opacity: 0, offset: 0 },
    { opacity: 0, offset: 0.8 },
    { opacity: 1, offset: 1 },
  ], 440, signal);
  const isCoverSettled = () => !!cover.querySelector(".image-frame:not([data-image-state='loading'])");
  const observer = new MutationObserver(() => { if (isCoverSettled()) cleanup(); });
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  let releaseTimer: number | undefined;
  function cleanup() {
    image.remove();
    observer.disconnect();
    window.clearTimeout(releaseTimer);
    signal.removeEventListener("abort", cleanup);
    window.removeEventListener("resize", interrupt);
    window.removeEventListener("scroll", onScroll);
  }
  function interrupt() {
    flight?.cancel();
    reveal?.cancel();
    cleanup();
  }
  function onScroll() {
    if (scrollX !== window.scrollX || scrollY !== window.scrollY) interrupt();
  }
  signal.addEventListener("abort", cleanup, { once: true });
  window.addEventListener("resize", interrupt);
  window.addEventListener("scroll", onScroll, { passive: true });
  void flight.finished.then(() => {
    if (isCoverSettled()) {
      cleanup();
      return;
    }
    image.classList.add("project-cover-between-loads");
    image.removeAttribute("style");
    cover.append(image);
    window.removeEventListener("resize", interrupt);
    window.removeEventListener("scroll", onScroll);
    observer.observe(cover, { subtree: true, attributes: true, attributeFilter: ["data-image-state"], childList: true });
    releaseTimer = window.setTimeout(cleanup, 1500);
  }, cleanup);
  return true;
}
