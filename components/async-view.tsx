import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { subscribeSettings } from "@/lib/api/data";
import { PageNotFound } from "@/lib/navigation";
import { PublicPageReady } from "@/components/public-page-motion";

// Existing presentational page functions are reused as asynchronous view loaders.
// They are called outside React rendering; components returned by them render normally.
export function AsyncView({
  load,
  live = false,
  publicView = false,
  retainedPath,
  visible = true,
}: {
  load: () => Promise<ReactNode>;
  live?: boolean;
  publicView?: boolean;
  retainedPath?: string;
  visible?: boolean;
}) {
  const location = useLocation();
  const [view, setView] = useState<{ key: string; node?: ReactNode; error?: boolean }>({ key: "" });
  const [revision, setRevision] = useState(0);
  const key = retainedPath ?? location.pathname + location.search;
  const mainId = visible ? "conteudo" : undefined;

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => setRevision((current) => current + 1), 100);
    };
    window.addEventListener("sall:refresh", refresh);
    if (!live) {
      return () => {
        clearTimeout(refreshTimer);
        window.removeEventListener("sall:refresh", refresh);
      };
    }
    const stop = subscribeSettings(refresh, true);
    return () => {
      clearTimeout(refreshTimer);
      window.removeEventListener("sall:refresh", refresh);
      stop();
    };
  }, [live]);

  useEffect(() => {
    let active = true;
    load().then(
      (node) => {
        if (active) setView({ key, node });
      },
      async (error) => {
        if (error instanceof PageNotFound) {
          const { default: NotFound } = await import("@/app/not-found");
          if (active) setView({ key, node: <NotFound /> });
          return;
        }
        if (active) {
          setView((current) => {
            if (retainedPath && current.key === key && current.node) return current;
            return { key, error: true };
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [load, key, revision, retainedPath]);

  if (view.key !== key) {
    return (
      <main
        id={mainId}
        className={key === "/" ? "home-page route-loading route-loading-home" : "page-main route-loading"}
        role="status"
        aria-label="Carregando conteúdo"
        aria-busy="true"
      >
        <span className="sr-only">Carregando…</span>
        <div className="route-skeleton" aria-hidden="true">
          {key === "/" && <span className="image-spinner" />}
        </div>
      </main>
    );
  }

  const content = view.error ? (
    <main id={mainId} className="message-page">
      <h1>Não foi possível carregar.</h1>
      <p>Confira sua conexão e a configuração do servidor.</p>
      <button className="solid-button" onClick={() => setRevision((current) => current + 1)}>
        Tentar novamente
      </button>
    </main>
  ) : (
    view.node
  );

  return (
    <>
      {content}
      {publicView && visible && <PublicPageReady path={location.pathname} />}
    </>
  );
}
