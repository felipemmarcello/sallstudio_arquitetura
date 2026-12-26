import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import "./admin.css";
import { AsyncView } from "@/components/async-view";
import { Brand } from "@/components/site-header";
import { AuthProvider, RequireAdministrator, useAccess } from "@/app/admin/login/auth";
import { AdminNav } from "@/app/admin/navegacao/admin-nav";
import { getMedia, getProject, getProjects, getSettings } from "@/lib/api/data";
import { api } from "@/lib/api/http";
import { PageNotFound } from "@/lib/navigation";
import { isLocalPreview } from "@/lib/site-mode";
import { categoryIds, defaultSettings, mediaUrl, type Category } from "@/lib/types";

function countProjectsByCategory(projects: { category: Category }[]): Record<Category, number> {
  const counts = Object.fromEntries(categoryIds.map((category) => [category, 0])) as Record<Category, number>;
  for (const project of projects) {
    if (Object.hasOwn(counts, project.category)) counts[project.category]++;
  }
  return counts;
}

const loadLoginView = () => import("@/app/admin/login/auth-form").then((module) => module.loadLogin());
const loadAccessesView = () => import("@/app/admin/acessos").then((module) => module.loadAccesses());

async function loadAdminList() {
  if (isLocalPreview) {
    const [{ ReadOnlyProjectList }, projects] = await Promise.all([
      import("@/app/admin/projetos/project-list"),
      getProjects(),
    ]);
    return <ReadOnlyProjectList projects={projects} />;
  }
  const [{ ProjectList }, { listAdminProjects }] = await Promise.all([
    import("@/app/admin/projetos/project-list"),
    import("@/lib/api/repository"),
  ]);
  return <ProjectList initial={await listAdminProjects()} />;
}

async function loadNewProject() {
  const [{ ProjectEditor }, { readAdminSettings }] = await Promise.all([
    import("@/app/admin/projetos/project-editor"),
    import("@/lib/api/repository"),
  ]);
  const settings = await readAdminSettings();
  return <ProjectEditor categoryTechnicalFields={settings.category_technical_fields} />;
}

async function loadSettings() {
  if (isLocalPreview) {
    const [{ SettingsEditor }, settings, projects] = await Promise.all([
      import("@/app/admin/configuracoes"),
      getSettings().catch(() => defaultSettings),
      getProjects().catch(() => []),
    ]);
    return <SettingsEditor initial={settings} projectCountsByCategory={countProjectsByCategory(projects)} />;
  }
  const [{ SettingsEditor }, { readAdminSettings, listAdminProjects }] = await Promise.all([
    import("@/app/admin/configuracoes"),
    import("@/lib/api/repository"),
  ]);
  const [settings, projects] = await Promise.all([readAdminSettings(), listAdminProjects()]);
  const coverId = projects.find((item) => item.cover_id)?.cover_id;
  return (
    <SettingsEditor
      initial={settings}
      projectPreviewImage={coverId ? mediaUrl(coverId) : null}
      projectCountsByCategory={countProjectsByCategory(projects)}
    />
  );
}

export function AdminAuthRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

export function AdminShell() {
  const access = useAccess();
  const content = (
    <>
      <AdminNav user={access.user} />
      <main id="conteudo" className="admin-main">
        <Outlet />
      </main>
    </>
  );
  return (
    <div className="admin-shell">
      <header className="admin-header">
        <Brand siteName="Sall Studio" />
        <span className="eyebrow">CENTRO ADMINISTRATIVO</span>
      </header>
      {isLocalPreview ? content : <RequireAdministrator>{content}</RequireAdministrator>}
    </div>
  );
}

export function AdminIndexRoute() {
  return <AsyncView load={loadAdminList} live={isLocalPreview} />;
}

export function AdminSettingsRoute() {
  return <AsyncView load={loadSettings} />;
}

export function AdminNewProjectRoute() {
  return <AsyncView load={loadNewProject} />;
}

export function AdminEditProjectRoute() {
  const { id = "" } = useParams();
  const load = useCallback(async () => {
    if (isLocalPreview) {
      const [{ ProjectEditor }, projects, settings] = await Promise.all([
        import("@/app/admin/projetos/project-editor"),
        getProjects(),
        getSettings().catch(() => defaultSettings),
      ]);
      const summary = projects.find((project) => project.id === id);
      if (!summary) throw new PageNotFound();
      const project = await getProject(summary.slug);
      if (!project || project.id !== id) throw new PageNotFound();
      const images = project.images ?? (await getMedia(id));
      return (
        <ProjectEditor
          key={id}
          initial={project}
          initialImages={images}
          categoryTechnicalFields={settings.category_technical_fields}
          readOnly
        />
      );
    }
    const [{ ProjectEditor }, { readAdminProject, readAdminSettings }] = await Promise.all([
      import("@/app/admin/projetos/project-editor"),
      import("@/lib/api/repository"),
    ]);
    const [project, settings] = await Promise.all([readAdminProject(id), readAdminSettings()]);
    if (!project) throw new PageNotFound();
    return (
      <ProjectEditor
        key={id}
        initial={project}
        initialImages={project.images}
        categoryTechnicalFields={settings.category_technical_fields}
      />
    );
  }, [id]);
  return <AsyncView load={load} />;
}

export function AdminPreviewProjectRoute() {
  const { id = "" } = useParams();
  const load = useCallback(
    () =>
      import("@/app/admin/projetos/project-preview").then((module) =>
        module.default({ params: Promise.resolve({ id }) }),
      ),
    [id],
  );
  return <AsyncView load={load} />;
}

export function LoginRoute() {
  const access = useAccess();
  const { state } = useLocation();
  if (isLocalPreview) return <Navigate to="/admin" replace />;
  if (!access.ready) return <main className="message-page" role="status">Verificando acesso…</main>;
  if (access.user && state?.logout === true) return <Logout />;
  return access.user ? <Navigate to="/admin" replace /> : <AsyncView load={loadLoginView} />;
}

function Logout() {
  const { setUser } = useAccess();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const finish = useEffectEvent(() => {
    setUser(null);
    void navigate("/admin/login", { replace: true, state: null });
  });

  useEffect(() => {
    let active = true;
    api("/admin/logout", "POST").then(
      () => {
        if (active) finish();
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <main className="message-page">
      {failed ? (
        <>
          <p role="alert">Não foi possível encerrar a sessão.</p>
          <button
            type="button"
            className="solid-button"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Tentar novamente
          </button>
        </>
      ) : (
        <p role="status">Encerrando a sessão…</p>
      )}
    </main>
  );
}

export function AdminAccessesRoute() {
  const { user } = useAccess();
  return user?.can_manage_access ? <AsyncView load={loadAccessesView} /> : <Navigate to="/admin" replace />;
}
