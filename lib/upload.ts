import { api } from "./api/http";
import { createImageVariants } from "./image-variants";
import { MAX_UPLOAD_BYTES } from "./validation";
import type { Media } from "./types";
export type PreparedImage = { image: Media; blob: Blob; name: string };

// Preparing a photo is local: nothing is written to the Worker until publication.
export async function prepareImage(
  file: File,
  kind: Media["kind"],
  projectId?: string,
): Promise<PreparedImage> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    !file.size || file.size > MAX_UPLOAD_BYTES
  )
    throw new Error("Use imagens JPEG, PNG ou WebP de até 15 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível abrir esta imagem.");
  }
  if (!bitmap.width || !bitmap.height) {
    bitmap.close();
    throw new Error("Não foi possível abrir esta imagem.");
  }
  const isFavicon = kind === "favicon";
  const scale = Math.min(
    1,
    (isFavicon ? 256 : 2200) / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  const side = Math.max(width, height);
  canvas.width = isFavicon ? side : width;
  canvas.height = isFavicon ? side : height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Seu navegador não conseguiu preparar a imagem.");
  }
  context.drawImage(
    bitmap,
    (canvas.width - width) / 2,
    (canvas.height - height) / 2,
    width,
    height,
  );
  bitmap.close();
  const preservePng =
    isFavicon ||
    ((kind === "project_card_logo" || kind === "footer_logo") &&
      file.type === "image/png");
  const format = preservePng ? "image/png" : "image/webp";
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (result) =>
        result
          ? resolve(result)
          : reject(new Error("Não foi possível otimizar a imagem.")),
      format,
      0.88,
    ),
  );
  const id = crypto.randomUUID();
  if (kind === "project" && !projectId) throw new Error("Imagem sem projeto.");
  if (!blob.size || blob.size > MAX_UPLOAD_BYTES) throw new Error("A imagem preparada deve ter até 15 MB.");
  const image: Media = { id, kind, project_id: projectId || null,
    width: canvas.width, height: canvas.height, sort_order: 0 };
  return { image, blob, name: file.name };
}

function sendPart(path: string, blob: Blob, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", "/api" + path);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(event.loaded / event.total);
    };
    const failure = () => reject(new Error("Não foi possível enviar a imagem. Tente novamente."));
    request.onerror = request.onabort = request.ontimeout = failure;
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) { resolve(); return; }
      let message: string | undefined;
      try { message = JSON.parse(request.responseText).error; } catch { /* Access may respond with HTML. */ }
      if (message) reject(new Error(message));
      else failure();
    };
    request.send(blob);
  });
}

export async function uploadPreparedImage(prepared: PreparedImage, onProgress?: (percent: number) => void) {
  const { id, kind, project_id, width, height } = prepared.image;
  const path = "/admin/media/" + id;
  const stage = await api<{ ready: boolean }>(path, "PUT", { kind, project_id, width, height });
  if (!stage.ready) {
    const variants = await createImageVariants(prepared.blob);
    const parts = [{ name: "original", blob: prepared.blob },
      ...variants.map(({ width, blob }) => ({ name: String(width), blob }))];
    let uploaded = 0;
    const size = parts.reduce((sum, part) => sum + part.blob.size, 0);
    for (const part of parts) {
      await sendPart(path + "/" + part.name, part.blob, (fraction) => {
        onProgress?.(Math.min(99, Math.round((uploaded + part.blob.size * fraction) / size * 100)));
      });
      uploaded += part.blob.size;
    }
  }
  const media = await api<Media>(path + "/complete", "POST");
  onProgress?.(100);
  return media;
}
