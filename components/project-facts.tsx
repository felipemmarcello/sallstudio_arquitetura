import {
  resolveProjectTechnicalFactGroups,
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
  const { primary, bottom } = resolveProjectTechnicalFactGroups(project, categoryFields);
  const singleColumn = primary.length <= 1 && bottom.length <= 1;

  return (
    <dl className={singleColumn ? "project-facts-single-column" : undefined}>
      {primary.map((fact, index) => (
        <div key={`primary-${fact.label}-${index}`}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
      {bottom.map((fact, index) => (
        <div
          key={`bottom-${fact.label}-${index}`}
          className={index === 0 ? "project-fact-bottom-start" : undefined}
        >
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
