import { MediaImage } from "@/components/media-image";

import Link from "@/lib/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import Fade from "embla-carousel-fade";
import useEmblaCarousel from "embla-carousel-react";
import type { ProjectSlide } from "@/lib/types";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeToMotion(callback: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function ProjectSlideshow({ slides }: { slides: ProjectSlide[] }) {
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false,
  );
  const [fadePlugins] = useState(() => [Fade({ breakpoints: { [reducedMotionQuery]: { active: false } } })]);
  const [viewportRef, carousel] = useEmblaCarousel({
    loop: true,
    duration: reducedMotion ? 0 : 65,
  }, slides.length > 1 ? fadePlugins : undefined);
  const [selected, setSelected] = useState(0);
  const [settled, setSettled] = useState(0);
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const [pausedByFocus, setPausedByFocus] = useState(false);
  const playing = !pausedByFocus && !reducedMotion;
  const currentSlide = slides[selected] ?? slides[0];
  const nextIndex = selected + 1 < slides.length ? selected + 1 : 0;
  const previousIndex = selected > 0 ? selected - 1 : slides.length - 1;
  const slideReady = !!currentSlide && loaded.has(currentSlide.id);
  const nextSlideReady = !!slides[nextIndex] && loaded.has(slides[nextIndex].id);

  useEffect(() => {
    if (!carousel) return;
    const onSettle = () => setSettled(carousel.selectedScrollSnap());
    const onSelect = () => {
      setSelected(carousel.selectedScrollSnap());
      if (reducedMotion) onSettle();
    };
    const onReInit = () => {
      onSelect();
      onSettle();
    };
    carousel.on("select", onSelect);
    carousel.on("settle", onSettle);
    carousel.on("reInit", onReInit);
    return () => {
      carousel.off("select", onSelect);
      carousel.off("settle", onSettle);
      carousel.off("reInit", onReInit);
    };
  }, [carousel, reducedMotion]);

  useEffect(() => {
    if (!carousel || slides.length < 2 || !playing || !slideReady || !nextSlideReady) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) carousel.scrollNext();
    }, 6500);
    return () => window.clearInterval(timer);
  }, [carousel, slides.length, playing, slideReady, nextSlideReady, selected]);

  if (!currentSlide) return null;

  return (
    <section
      className="home-slideshow"
      aria-label="Fotos dos projetos de arquitetura"
      aria-roledescription="carrossel"
      onFocusCapture={() => setPausedByFocus(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setPausedByFocus(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") carousel?.scrollPrev();
        if (event.key === "ArrowRight") carousel?.scrollNext();
      }}
    >
      <div className="slideshow-viewport" ref={viewportRef}>
        <div className="slideshow-track">
          {slides.map((slide, index) => (
            <div
              className="slideshow-slide"
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} de ${slides.length}: ${slide.title}`}
              aria-hidden={index !== selected}
            >
              {(index === selected || loaded.has(slide.id) ||
                (slideReady && (index === nextIndex || index === previousIndex))) && <MediaImage
                src={slide.src}
                media={slide.source}
                alt={slide.alt}
                preferMediaAlt
                sizes="100vw"
                upscaleFit={index === selected || index === settled ? "cover" : undefined}
                fetchPriority={index === selected ? "high" : "low"}
                loading="eager"
                onReadyChange={(ready) => setLoaded((current) => {
                  if (current.has(slide.id) === ready) return current;
                  const next = new Set(current);
                  if (ready) next.add(slide.id); else next.delete(slide.id);
                  return next;
                })}
              />}
            </div>
          ))}
        </div>
      </div>
      <div className="slideshow-bottom">
        <Link className="slideshow-project" href={currentSlide.href}>
          {currentSlide.title}
        </Link>
      </div>
    </section>
  );
}
