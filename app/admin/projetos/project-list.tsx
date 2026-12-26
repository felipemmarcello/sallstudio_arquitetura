import { MediaImage } from "@/components/media-image";
import Link from "@/lib/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getSettings, saveProjectDescriptions } from "@/lib/api/data";
import { isLocalPreview } from "@/lib/site-mode";
import { Plus, ArrowUpRight, Eye } from "lucide-react";
import { type AdminProjectSummary, type Project, categories, mediaUrl } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { DeleteDialog } from "./delete-dialog";
import { clearProjectViews, deleteWebProject } from "@/lib/api/repository";

function DescriptionSetting() {
  const id = useId();
  const [saved, setSaved] = useState<boolean>();
  const [visible, setVisible] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getSettings().then(({ show_project_descriptions }) => {
      setSaved(show_project_descriptions);
      setVisible(show_project_descriptions);
    }).catch(() => setMessage("Não foi possível carregar a preferência. Atualize a página."));
  }, []);

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      await saveProjectDescriptions(visible);
      setSaved(visible);
      setMessage(isLocalPreview ? "Preferência salva neste navegador." : "Preferência salva.");
    } catch {
      setMessage("Não foi possível salvar a preferência. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="my-6 flex flex-wrap items-center gap-3 text-sm"
      onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="flex items-center gap-2">
        <input id={id} type="checkbox" className="size-4 shrink-0 accent-primary"
          checked={visible} disabled={saved === undefined || saving}
          onChange={(event) => { setVisible(event.target.checked); setMessage(""); }} />
        <label htmlFor={id}>Exibir a descrição de todos os projetos</label>
      </div>
      <Button type="submit" variant="outline" disabled={saved === undefined || saved === visible || saving}>
        {saving ? "Salvando…" : "Salvar"}
      </Button>
      <span role="status">{message || (isLocalPreview && "Apenas neste navegador.")}</span>
    </form>
  );
}

function ProjectViews({ project, onClear }: {
  project: AdminProjectSummary;
  onClear: (period: string) => Promise<void>;
}) {
  const period = useRef<HTMLSelectElement>(null);
  const periodId = useId();
  const count = project.view_count;
  return (
    <div className="admin-project-views">
      <p>
        <Eye size={18} aria-hidden="true" />
        {count.toLocaleString("pt-BR")} {count === 1 ? "visualização" : "visualizações"}
      </p>
      <DeleteDialog
        label="Limpar histórico"
        accessibleLabel={`Limpar histórico de ${project.title}`}
        description={`Somente as visualizações de “${project.title}” no período escolhido serão apagadas. Esta ação não pode ser desfeita.`}
        disabled={count === 0}
        onConfirm={() => onClear(period.current!.value)}
      >
        <label className="text-sm" htmlFor={periodId}>Período a apagar</label>
        <select ref={period} id={periodId} className="editor-select rounded-md border border-input px-3 text-sm shadow-xs">
          <option value="1w">Última semana</option>
          <option value="1m">Último mês</option>
          <option value="3m">Últimos 3 meses</option>
          <option value="6m">Últimos 6 meses</option>
          <option value="12m">Últimos 12 meses</option>
        </select>
      </DeleteDialog>
    </div>
  );
}

export function ReadOnlyProjectList({ projects }: { projects: Project[] }) {
  return <ProjectRows projects={projects} />;
}

export function ProjectList({ initial }: { initial: AdminProjectSummary[] }) {
  const [projects, setProjects] = useState(initial);
  const [notice, setNotice] = useState("");
  async function clearViews(project: AdminProjectSummary, period: string) {
    const result = await clearProjectViews(project.id, period);
    setProjects((rows) => rows.map((row) => row.id === project.id
      ? { ...row, view_count: result.view_count } : row));
    setNotice(result.cleared
      ? `Histórico de “${project.title}” limpo no período escolhido.`
      : `Nenhuma visualização de “${project.title}” no período escolhido.`);
  }
  async function remove(id: string) {
    const result = await deleteWebProject(id);
    setProjects((rows) => rows.filter((p) => p.id !== id));
    setNotice(
      result.cleanupPending
        ? "Projeto excluído. Alguns arquivos precisam de limpeza no armazenamento; consulte o README."
        : "Projeto excluído.",
    );
  }
  return (
    <ProjectRows projects={projects} notice={notice} actions={(p) => (
      <>
        <ProjectViews project={p} onClear={(period) => clearViews(p, period)} />
        <div className="admin-row-actions">
          <Button asChild variant="outline">
            <Link href={"/admin/projetos/" + p.id}>
              Editar
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </Button>
          <DeleteDialog
            label="Excluir projeto"
            description="O projeto e suas imagens serão excluídos. Esta ação não pode ser desfeita."
            onConfirm={() => remove(p.id)}
          />
        </div>
      </>
    )} />
  );
}

function ProjectRows<T extends Project>({ projects, notice, actions }: {
  projects: T[];
  notice?: string;
  actions?: (project: T) => ReactNode;
}) {
  const readOnly = !actions;
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <span className="eyebrow">PORTFÓLIO</span>
          <h1>Projetos</h1>
          <p>
            {projects.length}{" "}
            {projects.length === 1 ? "projeto" : "projetos"}{" "}
            {readOnly ? "publicado" : "cadastrado"}{projects.length !== 1 && "s"}
          </p>
        </div>
        {!readOnly && <Button asChild className="solid-button">
          <Link href="/admin/projetos/novo">
            <Plus size={18} aria-hidden="true" />
            Criar projeto
          </Link>
        </Button>}
      </div>
      {readOnly && (
        <p className="form-notice">Modo de consulta local. Os projetos publicados estão disponíveis apenas para leitura.</p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      <DescriptionSetting />
      {!projects.length ? (
        <Empty className="admin-empty">
          {readOnly ? <EmptyTitle>Nenhum projeto publicado.</EmptyTitle> : (
            <>
              <EmptyHeader>
                <EmptyTitle>O primeiro projeto começa aqui.</EmptyTitle>
                <EmptyDescription>
                  Preencha os dados, adicione as fotos e publique o projeto.
                </EmptyDescription>
              </EmptyHeader>
              <Button asChild variant="outline">
                <Link href="/admin/projetos/novo">Criar projeto</Link>
              </Button>
            </>
          )}
        </Empty>
      ) : (
        <div className="admin-project-list">
          {projects.map((p) => (
            <article key={p.id}>
              <div className="admin-thumb">
                {p.cover_id ? (
                  <MediaImage
                    src={mediaUrl(p.cover_id)}
                    media={p.cover}
                    alt=""
                    width={150}
                    height={110}
                    sizes="140px"
                    loading="lazy"
                  />
                ) : (
                  <span>Sem capa</span>
                )}
              </div>
              <div className="admin-project-name">
                {p.published && <span className="status-label is-published">Publicado</span>}
                <h2>{p.title || "Projeto sem título"}</h2>
                <p>
                  {categories[p.category]}
                  {readOnly && p.location && ` · ${p.location}`}
                  {readOnly && p.year && ` · ${p.year}`}
                </p>
              </div>
              {actions ? actions(p) : (
                <div className="admin-row-actions">
                  <Button asChild variant="outline">
                    <Link href={`/admin/projetos/${p.id}`} aria-label={`Prévia da edição de ${p.title}`}>
                      Prévia da edição
                      <Eye size={16} aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/projetos/${p.category}/${p.slug}`} aria-label={`Ver projeto ${p.title}`}>
                      Ver projeto
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
