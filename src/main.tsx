import { createRoot } from "react-dom/client";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  useLocation,
  useMatch,
  useOutletContext,
  useParams,
} from "react-router-dom";
import { AsyncView } from "@/components/async-view";
import { getSettings, subscribeSettings } from "@/lib/api/data";
import { defaultSettings } from "@/lib/types";
import { SiteMetadata } from "@/components/site-metadata";
import { isLocalPreview } from "@/lib/site-mode";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PublicPageMotion } from "@/components/public-page-motion";
import { ProjectsListingContext } from "@/app/public/projects-listing-context";
import "@/app/globals.css";

const loadHome = () => import("@/app/public/home").then((module) => module.default());
const loadProjects = () => import("@/app/public/projects").then((module) => module.default());
const loadAbout = () => import("@/app/public/about").then((module) => module.default());
const loadContact = () => import("@/app/public/contact").then((module) => module.default());
const loadNotFound = () => import("@/app/not-found").then(({ default: NotFound }) => <NotFound />);

const loadAdminRoutes = () => import("@/app/admin/routes");
const AdminAuthRoot = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminAuthRoot })));
const AdminLoginRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.LoginRoute })));
const AdminShell = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminShell })));
const AdminIndexRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminIndexRoute })));
const AdminSettingsRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminSettingsRoute })));
const AdminNewProjectRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminNewProjectRoute })));
const AdminEditProjectRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminEditProjectRoute })));
const AdminPreviewProjectRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminPreviewProjectRoute })));
const AdminAccessesRoute = lazy(() => loadAdminRoutes().then((module) => ({ default: module.AdminAccessesRoute })));

const adminFallback = (
  <main id="conteudo" className="message-page" role="status" aria-busy="true">
    Carregando painel…
  </main>
);

function PublicShell() {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getSettings>>>();
  useEffect(
    () =>
      subscribeSettings(() => {
        getSettings()
          .then(setSettings)
          .catch(() => setSettings((current) => current ?? defaultSettings));
      }),
    [],
  );
  return (
    <PublicPageMotion
      header={<SiteHeader siteName={settings?.site_name || "Sall Studio"} />}
      footer={
        <SiteFooter
          instagram={settings?.instagram || ""}
          whatsapp={settings?.whatsapp || ""}
          siteName={settings?.site_name || "Sall Studio"}
          footerLogoId={settings?.footer_logo_id ?? null}
          footerLogoVisible={settings?.footer_logo_visible ?? true}
          footerLogoSize={settings?.footer_logo_size ?? 100}
          footerLogoPositionX={settings?.footer_logo_position_x ?? 50}
          footerLogoPositionY={settings?.footer_logo_position_y ?? 50}
          footerLogoReady={settings !== undefined}
        />
      }
    />
  );
}

function ProjectsRoute() {
  const { search } = useLocation();
  const visible = !!useMatch({ path: "/projetos", end: true });
  const [lastListingSearch, setLastListingSearch] = useState<string | null>(null);
  const ready = useOutletContext();
  useLayoutEffect(() => {
    if (visible) setLastListingSearch(search);
  }, [search, visible]);
  return (
    <>
      {(visible || lastListingSearch !== null) && (
        <div className="portfolio-listing" hidden={!visible}>
          <ProjectsListingContext.Provider value={{ search: visible ? search : lastListingSearch ?? "", visible }}>
            <AsyncView load={loadProjects} live publicView retainedPath="/projetos" visible={visible} />
          </ProjectsListingContext.Provider>
        </div>
      )}
      <Outlet context={ready} />
    </>
  );
}

function PublicProjectRoute() {
  const { slug = "", category } = useParams();
  const load = useCallback(
    () =>
      import("@/app/public/project").then((module) =>
        module.default({ params: Promise.resolve({ slug, category }) }),
      ),
    [slug, category],
  );
  return <AsyncView load={load} live publicView />;
}

function RouteEffects() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: pathname.startsWith("/admin") ? "auto" : "instant" });
  }, [pathname]);
  return null;
}

function AppLayout() {
  return (
    <>
      <RouteEffects />
      <SiteMetadata />
      <Outlet />
    </>
  );
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<AppLayout />}>
      <Route element={<PublicShell />}>
        <Route index element={<AsyncView load={loadHome} live publicView />} />
        <Route path="projetos" element={<ProjectsRoute />}>
          <Route index element={null} />
          <Route path=":slug" element={<PublicProjectRoute />} />
          <Route path=":category/:slug" element={<PublicProjectRoute />} />
        </Route>
        <Route path="sobre-nos" element={<AsyncView load={loadAbout} live publicView />} />
        <Route path="contato" element={<AsyncView load={loadContact} live publicView />} />
        <Route path="*" element={<AsyncView load={loadNotFound} publicView />} />
      </Route>
      <Route
        path="admin"
        element={
          <Suspense fallback={adminFallback}>
            <AdminAuthRoot />
          </Suspense>
        }
      >
        <Route path="login" element={<AdminLoginRoute />} />
        <Route element={<AdminShell />}>
          <Route index element={<AdminIndexRoute />} />
          <Route path="configuracoes" element={<AdminSettingsRoute />} />
          <Route path="projetos/:id" element={<AdminEditProjectRoute />} />
          <Route
            path="projetos/novo"
            element={isLocalPreview ? <Navigate to="/admin" replace /> : <AdminNewProjectRoute />}
          />
          {isLocalPreview ? (
            <Route path="*" element={<Navigate to="/admin" replace />} />
          ) : (
            <>
              <Route path="acessos" element={<AdminAccessesRoute />} />
              <Route path="projetos/:id/preview" element={<AdminPreviewProjectRoute />} />
            </>
          )}
        </Route>
      </Route>
    </Route>,
  ),
);

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
