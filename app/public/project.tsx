import { notFound } from "@/lib/navigation";
import { getProject, getMedia, getSettings, recordProjectView } from "@/lib/api/data";
import { getCategoryTechnicalFields } from "@/lib/types";
import { Gallery } from "@/components/gallery";
import { ProjectFacts } from "@/components/project-facts";
import { Navigate } from "react-router-dom";
import { useEffect, useRef } from "react";
import { isLocalPreview } from "@/lib/site-mode";

function ProjectEffects({ id, title }: { id: string; title: string }) {
  const recorded = useRef<string | null>(null);
  useEffect(() => { document.title = `${title} | Sall Studio`; }, [title]);
  useEffect(() => {
    if (isLocalPreview || recorded.current === id) return;
    recorded.current = id;
    recordProjectView(id);
  }, [id]);
  return null;
}

type Props = { params: Promise<{ slug: string; category?: string }> };
export default async function ProjectPage({ params }: Props) {
  const { slug, category } = await params;
  const [p, settings] = await Promise.all([getProject(slug), getSettings().catch(() => null)]);
  if (!p) notFound();
  if (category !== p.category) return <Navigate to={`/projetos/${p.category}/${p.slug}`} replace />;
  const images = p.images ?? await getMedia(p.id);
  return (
    <main id="conteudo" className="page-main project-detail">
      <ProjectEffects id={p.id} title={p.title} />
      <header className="page-heading">
        <h1>{p.title}</h1>
      </header>
      <section className="project-description">
        <div>
          <ProjectFacts
            project={p}
            categoryFields={getCategoryTechnicalFields(settings?.category_technical_fields, p.category)}
          />
        </div>
        {settings?.show_project_descriptions && p.description && (
          <div><p className="preserve-lines">{p.description}</p></div>
        )}
      </section>
      <Gallery key={p.id} images={images} title={p.title} coverId={p.cover_id} progressiveLoading />
    </main>
  );
}
