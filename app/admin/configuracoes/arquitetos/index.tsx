import { MediaImage } from "@/components/media-image";
import { Upload } from "lucide-react";
import type { ReactNode } from "react";
import { architects, siteImageFields, type SiteSettings, type SiteImageKind } from "@/lib/types";

interface ArchitectsTabProps {
  settings: SiteSettings;
  busy: boolean;
  imageSource: (kind: SiteImageKind, id: string | null) => string | null;
  selectImage: (file: File | undefined, kind: SiteImageKind) => void;
  removeImageControl: (kind: SiteImageKind, id: string | null) => ReactNode;
  hidden: boolean;
}

export function ArchitectsTab({
  settings,
  busy,
  imageSource,
  selectImage,
  removeImageControl,
  hidden,
}: ArchitectsTabProps) {
  return (
    <section
      className="editor-section"
      role="tabpanel"
      id="settings-panel-arquitetos"
      aria-labelledby="settings-tab-arquitetos"
      hidden={hidden}
    >
      <h2>Arquitetos</h2>
      <div className="settings-images">
        {architects.map((architect) => {
          const imageId = settings[siteImageFields[architect.kind]];
          const image = imageSource(architect.kind, imageId);
          const inputId = `${architect.kind}-upload`;
          const name = settings[architect.nameKey] ?? architect.name;
          return (
            <div key={architect.kind}>
              <div className="architect-name-editor">
                <h3>{name}</h3>
              </div>
              {image ? (
                <MediaImage
                  className="settings-individual-portrait"
                  src={image}
                  alt={`Foto de ${name}`}
                  width={400}
                  height={500}
                  loading="lazy"
                  sizes="(max-width: 700px) 92vw, 320px"
                />
              ) : (
                <div className="individual-portrait-placeholder">
                  Nenhuma foto cadastrada
                </div>
              )}
              <div className="image-upload-actions">
                <label className="upload-control" htmlFor={inputId}>
                  <Upload size={16} aria-hidden="true" />
                  {image ? "Trocar fotografia" : "Escolher fotografia"}
                  <input
                    id={inputId}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busy}
                    onChange={(e) => {
                      selectImage(e.target.files?.[0], architect.kind);
                      e.target.value = "";
                    }}
                  />
                </label>
                {removeImageControl(architect.kind, imageId)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
