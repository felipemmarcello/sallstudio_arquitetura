import { notFound } from "@/lib/navigation";
import Link from "@/lib/navigation";

import { uuid } from "@/lib/validation";
import { ProjectFacts } from "@/components/project-facts";
import { readAdminProject } from "@/lib/api/repository";
import { getSettings } from "@/lib/api/data";
import { getCategoryTechnicalFields } from "@/lib/types";
import { Gallery } from "@/components/gallery";
export default async function Preview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const [project, settings] = await Promise.all([readAdminProject(id.data), getSettings()]);
  if (!project) notFound();
  return (
    <>
      <div className="preview-notice">
        Prévia administrativa — somente alterações salvas.{" "}
        <Link href={"/admin/projetos/" + project.id}>Voltar à edição</Link>
      </div>
      <header className="page-heading">
        <h1>{project.title || "Projeto sem título"}</h1>
      </header>
      <section className="project-description">
        <div>
          <ProjectFacts
            project={project}
            categoryFields={getCategoryTechnicalFields(settings.category_technical_fields, project.category)}
          />
        </div>
        {settings.show_project_descriptions && project.description && (
          <p className="preserve-lines">{project.description}</p>
        )}
      </section>
      <Gallery images={project.images} title={project.title} />
    </>
  );
}
