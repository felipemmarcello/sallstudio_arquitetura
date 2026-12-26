const IMAGE_VARIANT_WIDTHS = [320, 640, 1280];

export async function createImageVariants(source: Blob) {
  const bitmap = await createImageBitmap(source);
  try {
    const variants: { width: number; blob: Blob }[] = [];
    for (const width of IMAGE_VARIANT_WIDTHS) {
      if (width >= bitmap.width) continue;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round(bitmap.height * width / bitmap.width));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar as versões da imagem.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível otimizar a imagem.")), "image/webp", 0.8);
      });
      variants.push({ width, blob });
    }
    return variants;
  } finally { bitmap.close(); }
}
