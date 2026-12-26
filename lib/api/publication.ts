import type { z } from "zod";
import { canPublish, projectSchema } from "../validation";
import type { AdminProject } from "../types";
import { uploadPreparedImage, type PreparedImage } from "../upload";
import { createWebProject, readAdminProject, saveWebProject } from "./repository";

type PublicationProgress = {
  stage: "saving" | "uploading" | "publishing";
  imageId?: string;
  percent?: number;
};

export async function saveProjectGallery(
  id: string,
  current: AdminProject | undefined,
  fields: z.infer<typeof projectSchema>,
  gallery: string[],
  photos: PreparedImage[],
  onProgress: (progress: PublicationProgress) => void,
) {
  if (!canPublish(fields, gallery)) throw new Error("Selecione uma capa da galeria antes de publicar.");
  if (fields.slideshow_image_ids?.some((imageId) => !gallery.includes(imageId))) {
    throw new Error("Selecione as fotos do slideshow na galeria do projeto.");
  }

  onProgress({ stage: "saving" });
  if (!current) {
    const existing = await readAdminProject(id);
    // Recover a lost acknowledgement only if the saved project still matches this form.
    if (existing?.published && existing.images.length === gallery.length
      && gallery.every((imageId, index) => existing.images[index].id === imageId)
      && Object.entries(fields).every(([key, value]) => JSON.stringify(value) === JSON.stringify(existing[key as keyof typeof fields]))) {
      return existing;
    }
    current = existing ?? await createWebProject(id, { ...fields, cover_id: null, slideshow_image_ids: [] });
    if (current.version !== 1 || current.published) {
      throw new Error("O projeto já foi alterado. Seu rascunho continua aberto. Confira a versão salva no painel.");
    }
  }

  for (const photo of photos) {
    const imageId = photo.image.id;
    onProgress({ stage: "uploading", imageId, percent: 0 });
    await uploadPreparedImage(photo, (percent) => onProgress({ stage: "uploading", imageId, percent }));
  }

  onProgress({ stage: "publishing" });
  return saveWebProject(id, { fields, gallery, published: true, version: current.version });
}
