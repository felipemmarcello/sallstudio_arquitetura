import { useEffect, useState } from "react";
import { MediaImage } from "@/components/media-image";
import { getSettings, subscribeSettings } from "@/lib/api/data";
import { faviconUrl, type SiteSettings } from "@/lib/types";
import { applyLoadedFavicon } from "@/lib/favicon";
import { useLocation } from "react-router-dom";

function titleForRoute(pathname: string, siteName: string): string | null {
  const path = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  if (path === "/") return siteName;
  if (path === "/projetos") return `Projetos | ${siteName}`;
  if (/^\/projetos\/[^/]/.test(path)) return null;
  if (path === "/sobre-nos") return `Sobre nós | ${siteName}`;
  if (path === "/contato") return `Contato | ${siteName}`;
  if (path === "/admin/login") return `Login administrativo | ${siteName}`;
  if (path === "/admin") return `Painel | ${siteName}`;
  if (path === "/admin/configuracoes") return `Dados do site | ${siteName}`;
  if (path === "/admin/acessos") return `Acessos | ${siteName}`;
  if (path === "/admin/projetos/novo") return `Novo projeto | ${siteName}`;
  if (/^\/admin\/projetos\/[^/]+\/preview$/.test(path)) return `Prévia do projeto | ${siteName}`;
  if (/^\/admin\/projetos\/[^/]+$/.test(path)) return `Editar projeto | ${siteName}`;
  return `Página não encontrada | ${siteName}`;
}

// Mounted above the routes so public pages, admin and login share the same icon.
export function SiteMetadata() {
  const [settings, setSettings] = useState<SiteSettings>();
  const { pathname } = useLocation();
  const isAdminRoute = /^\/admin(?:\/|$)/.test(pathname);
  useEffect(() => {
    let active = true;
    const load = () => {
      getSettings().then((value) => { if (active) setSettings(value); }).catch(() => {});
    };
    if (isAdminRoute) {
      load();
      const onRefresh = () => load();
      window.addEventListener("sall:refresh", onRefresh);
      return () => {
        active = false;
        window.removeEventListener("sall:refresh", onRefresh);
      };
    }
    const stop = subscribeSettings(load);
    return () => { active = false; stop(); };
  }, [isAdminRoute]);
  useEffect(() => {
    const title = titleForRoute(pathname, settings?.site_name || "Sall Studio");
    if (title) document.title = title;
  }, [pathname, settings?.site_name]);
  return settings && <MediaImage src={faviconUrl(settings)} alt="" width={32} height={32}
    style={{ display: "none" }} onLoad={(event) => {
      applyLoadedFavicon(event.currentTarget.currentSrc || event.currentTarget.src);
    }} />;
}
