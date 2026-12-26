import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Media } from "@/lib/types";

type Original = { controller: AbortController; url?: string | null };
type PrefetchPlan = {
  current?: string;
  wanted: string[];
  background: boolean;
  loadingVisibleThumbnails: boolean;
};
const retainedOriginals = 3;

function release({ controller, url }: Original) {
  controller.abort();
  if (url) URL.revokeObjectURL(url);
}

export function useGalleryOriginals(
  images: Media[], enabled: boolean, selected: number, hinted: string | null,
  visibleIds: string[], loadingVisibleThumbnails: boolean,
) {
  const requests = useRef(new Map<string, Original>());
  const plan = useRef<PrefetchPlan>({ wanted: [], background: false, loadingVisibleThumbnails: false });
  const [sources, setSources] = useState(new Map<string, string | null>());
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);

  const pump = useEffectEvent(() => {
    const active = requests.current;
    const { current, wanted, background, loadingVisibleThumbnails: waitingForThumbs } = plan.current;

    const start = (id: string, priority: "high" | "low") => {
      const request: Original = { controller: new AbortController() };
      const { signal } = request.controller;
      active.set(id, request);
      void fetch(`/api/media/${encodeURIComponent(id)}/original`, { signal, cache: "no-cache", priority })
        .then(async (response) => {
          if (!response.ok) throw new Error("Imagem indisponível.");
          const blob = await response.blob();
          if (signal.aborted) return;
          const url = URL.createObjectURL(blob);
          request.url = url;
          setSources((previous) => new Map(previous).set(id, url));
        })
        .catch(() => {
          if (signal.aborted) return;
          request.url = null;
          setSources((previous) => new Map(previous).set(id, null));
        })
        .finally(() => {
          if (!signal.aborted) pump();
        });
    };

    if (current && !active.has(current)) start(current, "high");
    if (!background || waitingForThumbs || [...active.values()].some(({ url }) => url === undefined)) return;
    const next = wanted.find((id) => !active.has(id));
    if (next) start(next, "low");
  });

  useEffect(() => {
    if (!enabled) return;
    const active = requests.current;
    const clear = () => {
      active.forEach(release);
      active.clear();
    };
    const refresh = () => {
      clear();
      setSources(new Map());
      pump();
    };
    const visibility = () => setPageVisible(!document.hidden);
    window.addEventListener("sall:media-refresh", refresh);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("sall:media-refresh", refresh);
      document.removeEventListener("visibilitychange", visibility);
      clear();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !images.length) {
      plan.current = { wanted: [], background: false, loadingVisibleThumbnails: false };
      return;
    }
    const active = requests.current;
    const current = images[selected]?.id;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const background = pageVisible && !connection?.saveData;
    const candidates = current
      ? [images[(selected + 1) % images.length].id, images[(selected + images.length - 1) % images.length].id]
      : [hinted, ...visibleIds];
    const available = new Set(images.map(({ id }) => id));
    const wanted = [...new Set([current, ...(background ? candidates : [])])]
      .filter((id): id is string => !!id && available.has(id)).slice(0, retainedOriginals);

    plan.current = { current, wanted, background, loadingVisibleThumbnails };

    const discarded: string[] = [];
    for (const [id, request] of active) {
      if (wanted.includes(id)) continue;
      release(request);
      active.delete(id);
      if (request.url !== undefined) discarded.push(id);
    }
    if (discarded.length) {
      setSources((previous) => {
        if (!discarded.some((id) => previous.has(id))) return previous;
        const next = new Map(previous);
        for (const id of discarded) next.delete(id);
        return next;
      });
    }

    pump();
  }, [enabled, images, selected, hinted, visibleIds, loadingVisibleThumbnails, pageVisible]);

  return sources;
}
