import { MediaImage } from "@/components/media-image";
import type { ImageLoad } from "@/components/image-loading";
import Link from "@/lib/navigation";
import { mediaUrl, type Project } from "@/lib/types";

function portfolioCoverSizes({ width, height }: { width?: number; height?: number }) {
  // Account for the extra pixels that a wide source needs to fill the 4:3 crop.
  const crop = width && height ? Math.max(1, (width / height) / (4 / 3)) : 1;
  const mobile = (88 * crop).toFixed(2);
  const tablet = (46 * crop).toFixed(2);
  const desktop = (31 * crop).toFixed(2);
  const desktopMax = (566 * crop).toFixed(2);
  return `(max-width: 700px) ${mobile}vw, (max-width: 1000px) ${tablet}vw, min(${desktop}vw, ${desktopMax}px)`;
}

export function ProjectCard({
  project,
  coverLoad,
  onCoverSettled,
  projectLogo,
  projectLogoSize = 110,
  projectLogoPositionX = 50,
  projectLogoPositionY = 50,
}: {
  project: Project;
  coverLoad?: ImageLoad | null;
  onCoverSettled?: () => void;
  projectLogo?: string | null;
  projectLogoSize?: number;
  projectLogoPositionX?: number;
  projectLogoPositionY?: number;
}) {
  return (
    <Link
      href={`/projetos/${project.category}/${project.slug}`}
      className="project-card project-card-image-only"
      aria-label={project.title}
    >
      <div className="project-cover" data-project-cover={project.cover_id ?? undefined}>
        {project.cover_id && coverLoad !== null && (
          <MediaImage
            src={mediaUrl(project.cover_id)}
            media={project.cover}
            alt={project.title}
            width="1000"
            height="750"
            loading={coverLoad ? "eager" : "lazy"}
            fetchPriority={coverLoad === "done" ? undefined : coverLoad}
            onSettled={onCoverSettled}
            sizes={portfolioCoverSizes}
          />
        )}
        <div className="project-card-overlay">
          <h2 className="project-card-overlay-title">{project.title}</h2>
          {projectLogo && (
            <span
              className="project-card-logo"
              aria-hidden="true"
              style={{
                width: `${projectLogoSize}%`,
                left: `${projectLogoPositionX}%`,
                top: `${projectLogoPositionY}%`,
              }}
            >
              <MediaImage src={projectLogo} alt="" responsive={false} loading="lazy" />
            </span>
          )}
          {(project.location || project.year !== null) && (
            <div className="project-card-overlay-details">
              {project.location && <span>{project.location}</span>}
              {project.year !== null && <span>{project.year}</span>}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
