import {
  resolveProjectTechnicalFacts,
  type CategoryTechnicalField,
  type Project,
} from "@/lib/types";

export function ProjectFacts({
  project,
  categoryFields,
}: {
  project: Project;
  categoryFields?: CategoryTechnicalField[];
}) {
  const facts = resolveProjectTechnicalFacts(project, categoryFields);

  return (
    <dl>
      {facts.map((fact, index) => (
        <div key={`${fact.label}-${index}`}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
