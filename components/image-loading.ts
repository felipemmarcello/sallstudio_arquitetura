import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type ImageLoad = "high" | "low" | "done";
type LoadingPlan = { order: string[]; rows: string[][] };

const backgroundLimit = 2;

export function useImageLoading(ids: readonly (string | null)[] | null, initialOrder: "visible" | "rows" = "visible", trackViewport = false) {
  const container = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<LoadingPlan>({ order: [], rows: [] });
  const [loads, setLoads] = useState<Map<string, ImageLoad>>(() => new Map());
  const [visibleIds, setVisibleIds] = useState<string[]>([]);

  const prioritize = useCallback((ids: string[]) => {
    setLoads((current) => {
      const pending = ids.filter((id) => !current.has(id) || current.get(id) === "low");
      if (!pending.length) return current;
      const next = new Map(current);
      for (const id of pending) next.set(id, "high");
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    if (!ids) return;
    const byRow = initialOrder === "rows";
    const tiles = Array.from(container.current?.children ?? []).flatMap((element, index) => {
      const id = ids[index];
      return id ? [{ element, id }] : [];
    });
    const positioned = tiles.map((tile) => ({ ...tile, rect: tile.element.getBoundingClientRect() }));
    // CSS columns flow down before moving right. Schedule work by the visible rows instead.
    positioned.sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
    const orderedIds = positioned.map(({ id }) => id);
    const activeIds = new Set(orderedIds);
    const firstTop = positioned[0]?.rect.top ?? 0;
    const visible = positioned.filter(({ rect }) => rect.top < firstTop + 1
      || (rect.top < window.innerHeight && rect.bottom > 0));
    const rows: string[][] = [];
    let rowTop = -Infinity;
    for (const { id, rect } of visible) {
      if (!rows.length || (byRow && rect.top >= rowTop + 1)) {
        rows.push([]);
        rowTop = rect.top;
      }
      rows[rows.length - 1].push(id);
    }
    setPlan({ order: orderedIds, rows });
    setLoads((current) => new Map([...current].filter(([id]) => activeIds.has(id))));
    if (!positioned.length) return;
    prioritize(rows[0]);

    const initialScroll = window.scrollY;
    const intersecting = new Set(positioned
      .filter(({ rect }) => rect.top < window.innerHeight && rect.bottom > 0)
      .map(({ id }) => id));
    const reportViewport = () => {
      if (!trackViewport) return;
      const current = orderedIds.filter((id) => intersecting.has(id));
      const next = !current.length && window.scrollY === initialScroll ? rows[0] : current;
      setVisibleIds((previous) =>
        previous.length === next.length && previous.every((id, index) => id === next[index]) ? previous : next);
    };
    reportViewport();
    let viewportChanged = !byRow;
    const prioritizeViewport = () => {
      viewportChanged = true;
      const visible = tiles.filter(({ element }) => {
        const { top, bottom } = element.getBoundingClientRect();
        return top < window.innerHeight && bottom > 0;
      }).map(({ id }) => id);
      prioritize(visible);
      if (trackViewport) {
        intersecting.clear();
        for (const id of visible) intersecting.add(id);
        reportViewport();
      }
    };
    // The first observer callback also sees lower rows. Only a viewport change can skip the sequence.
    const onFirstScroll = () => {
      if (window.scrollY === initialScroll) return;
      window.removeEventListener("scroll", onFirstScroll);
      prioritizeViewport();
    };
    const idsByTile = new Map(tiles.map(({ element, id }) => [element, id]));
    const observer = window.IntersectionObserver && new IntersectionObserver((entries) => {
      if (trackViewport) {
        for (const { target, isIntersecting } of entries) {
          const id = idsByTile.get(target)!;
          if (isIntersecting) intersecting.add(id); else intersecting.delete(id);
        }
        reportViewport();
      }
      if (viewportChanged) prioritize(entries.filter((entry) => entry.isIntersecting).map(({ target }) => idsByTile.get(target)!));
    });
    const onScroll = observer ? onFirstScroll : prioritizeViewport;
    if (byRow || !observer) {
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", prioritizeViewport);
    }
    for (const { element } of tiles) observer?.observe(element);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", prioritizeViewport);
    };
  }, [ids, initialOrder, prioritize, trackViewport]);

  useEffect(() => {
    if (!ids || !plan.order.length) return;
    setLoads((current) => {
      const active = [...current.values()];
      if (active.includes("high")) return current;
      const activeIds = new Set(ids);
      for (const row of plan.rows) {
        const visible = row.filter((id) => activeIds.has(id) && current.get(id) !== "done");
        if (!visible.length) continue;
        const next = new Map(current);
        for (const id of visible) next.set(id, "high");
        return next;
      }
      const slots = backgroundLimit - active.filter((priority) => priority === "low").length;
      if (slots <= 0) return current;
      const pending = plan.order.filter((id) => activeIds.has(id) && !current.has(id)).slice(0, slots);
      if (!pending.length) return current;
      const next = new Map(current);
      for (const id of pending) next.set(id, "low");
      return next;
    });
  }, [ids, plan, loads]);

  function finish(id: string) {
    setLoads((current) => {
      if (!current.has(id) || current.get(id) === "done") return current;
      return new Map(current).set(id, "done");
    });
  }

  return { container, loads, finish, visibleIds };
}
