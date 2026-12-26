import { MediaImage } from "@/components/media-image";
import Link from "@/lib/navigation";
import { ArrowUpRight } from "lucide-react";
import { getSettings, getProjects, getProjectSlides } from "@/lib/api/data";
import { mediaUrl, type Project } from "@/lib/types";
import { ProjectSlideshow } from "@/components/project-slideshow";
import { sortRecentProjects } from "@/lib/recent-projects";

function summarizeText(text: string, maxLength = 190) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  const slice = normalized.slice(0, maxLength);
  const boundary = slice.lastIndexOf(" ");
  return `${(boundary > 80 ? slice.slice(0, boundary) : slice).trimEnd()}…`;
}

function projectMetaLine(project: Project, includeArea = false) {
  return [project.location, project.year ? String(project.year) : "", includeArea && project.area]
    .filter(Boolean)
    .join(" · ");
}

export default async function Home() {
  const [settings, allProjects, slides] = await Promise.all([
    getSettings(),
    getProjects(),
    getProjectSlides(),
  ]);

  const [leadProject, ...secondaryProjects] = sortRecentProjects(allProjects).slice(0, 4);

  return (
    <main id="conteudo" className="home-page">
      {slides.length > 0 ? (
        <ProjectSlideshow key={slides.map(({ id }) => id).join(",")} slides={slides} />
      ) : (
        <section className="home-slideshow slideshow-empty">
          <span className="eyebrow">
            {settings.site_name.toLocaleUpperCase()} — ARQUITETURA
          </span>
          {settings.hero_title && (
            <p className="preserve-lines">{settings.hero_title}</p>
          )}
          <Link href="/projetos" className="text-link">
            Conheça nossos projetos <ArrowUpRight size={21} aria-hidden="true" />
          </Link>
        </section>
      )}

      <div className="home-dossier">
        <h1 className="sr-only">{settings.site_name}</h1>
        <section className="home-showcase">
          <div className="home-showcase-header">
            <h2>Projetos recentes</h2>
          </div>

          {leadProject ? (
            <div className="showcase-layout">
              <Link
                href={`/projetos/${leadProject.category}/${leadProject.slug}`}
                className="project-card showcase-lead home-reveal"
              >
                <article className="showcase-lead-inner">
                  <div
                    className="project-cover showcase-lead-media"
                    data-project-cover={leadProject.cover_id ?? undefined}
                  >
                    {leadProject.cover_id && (
                      <MediaImage
                        src={mediaUrl(leadProject.cover_id)}
                        media={leadProject.cover}
                        alt={leadProject.title}
                        width="1280"
                        height="860"
                        loading="lazy"
                        sizes="(max-width: 900px) 92vw, 56vw"
                      />
                    )}
                  </div>
                  <div className="showcase-lead-body">
                    <h3>{leadProject.title}</h3>
                    {projectMetaLine(leadProject, true) && (
                      <p className="showcase-meta">{projectMetaLine(leadProject, true)}</p>
                    )}
                    {leadProject.description && (
                      <p className="showcase-excerpt">
                        {summarizeText(leadProject.description)}
                      </p>
                    )}
                  </div>
                </article>
              </Link>

              {secondaryProjects.length > 0 && (
                <div
                  className="showcase-grid"
                  data-count={secondaryProjects.length}
                >
                  {secondaryProjects.map((project) => (
                    <Link
                      key={project.id}
                      href={`/projetos/${project.category}/${project.slug}`}
                      className="project-card showcase-item home-reveal"
                    >
                      <article>
                        <div
                          className="project-cover"
                          data-project-cover={project.cover_id ?? undefined}
                        >
                          {project.cover_id && (
                            <MediaImage
                              src={mediaUrl(project.cover_id)}
                              media={project.cover}
                              alt={project.title}
                              width="1000"
                              height="750"
                              loading="lazy"
                              sizes={
                                secondaryProjects.length === 3
                                  ? "(max-width: 700px) 88vw, (max-width: 1100px) 44vw, 30vw"
                                  : "(max-width: 700px) 88vw, 44vw"
                              }
                            />
                          )}
                        </div>
                        <div className="showcase-item-meta">
                          <h3>{project.title}</h3>
                          {projectMetaLine(project) && (
                            <p className="showcase-item-location">
                              {projectMetaLine(project)}
                            </p>
                          )}
                        </div>
                      </article>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="showcase-empty">
              <p>Nosso portfólio está em preparação. Novos projetos em breve.</p>
              <Link href="/contato" className="text-link">
                <span>Converse com {settings.site_name}</span>
              </Link>
            </div>
          )}
        </section>

      </div>
    </main>
  );
}
