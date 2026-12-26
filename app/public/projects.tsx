import Link from "@/lib/navigation";
import { getProjects, getSettings } from "@/lib/api/data";
import { categories, mediaUrl } from "@/lib/types";
import { ProjectCard } from "@/components/project-card";
import { ProjectResults } from "@/components/project-results";
import { useImageLoading } from "@/components/image-loading";
import { useContext, useMemo } from "react";
import type { Project } from "@/lib/types";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { ProjectsListingContext } from "./projects-listing-context";

export { ProjectsListingContext };

export default async function Projects() {
  const [projects, settings] = await Promise.all([getProjects(), getSettings()]);
  return <ProjectsView allProjects={projects} settings={settings} />;
}

function ProjectsView({ allProjects, settings }: { allProjects: Project[]; settings: Awaited<ReturnType<typeof getSettings>> }) {
  const { search, visible } = useContext(ProjectsListingContext);
  const categoria = new URLSearchParams(search).get("categoria");
  const category =
    categoria && Object.hasOwn(categories, categoria) ? categoria : undefined;
  const projects = useMemo(() => category ? allProjects.filter((project) => project.category === category) : allProjects,
    [allProjects, category]);
  const coverIds = useMemo(() => projects.map(({ cover_id }) => cover_id), [projects]);
  const { container, loads, finish } = useImageLoading(visible ? coverIds : null, "rows");
  const projectLogo = settings.project_card_logo_id
    ? mediaUrl(settings.project_card_logo_id)
    : null;
  return (
    <main id={visible ? "conteudo" : undefined} className="page-main projects-page">
      <nav
        className="project-filters"
        aria-label="Filtrar projetos por categoria"
      >
        {Object.entries(categories).map(
          ([value, label]) => (
            <Link
              key={value}
              href={category === value ? "/projetos" : "/projetos?categoria=" + value}
              aria-current={category === value ? "page" : undefined}
            >
              {label}
            </Link>
          ),
        )}
      </nav>
      <ProjectResults category={category}>
        {projects.length ? (
          <div className="projects-grid projects-grid-gallery" ref={container}>
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                coverLoad={project.cover_id ? loads.get(project.cover_id) ?? null : null}
                onCoverSettled={project.cover_id ? () => finish(project.cover_id!) : undefined}
                projectLogo={projectLogo}
                projectLogoSize={settings.project_card_logo_size}
                projectLogoPositionX={settings.project_card_logo_position_x}
                projectLogoPositionY={settings.project_card_logo_position_y}
              />
            ))}
          </div>
        ) : (
          <Empty className="portfolio-empty">
            <EmptyHeader>
              <span className="empty-line" aria-hidden="true" />
              <EmptyTitle>
                {category
                  ? "Novos projetos, em breve."
                  : "Nosso portfólio está em preparação."}
              </EmptyTitle>
              <EmptyDescription>
                {category
                  ? `Em breve, novos projetos na categoria ${categories[category as keyof typeof categories]}.`
                  : "Em breve, nossos projetos estarão por aqui."}
              </EmptyDescription>
            </EmptyHeader>
            <Link href="/contato" className="text-link">
              Converse com {settings.site_name}
            </Link>
          </Empty>
        )}
      </ProjectResults>
    </main>
  );
}
