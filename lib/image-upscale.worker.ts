export type UpscaleRequest = {
  id: number;
  source: ImageBitmap;
  width: number;
  height: number;
  scale: number;
};

export type UpscaleResult = { id: number; bitmap?: ImageBitmap };

function sharpenEdges({ data, width, height }: ImageData, scale: number) {
  const luminance = new Uint8Array(width * height);
  for (let pixel = 0, offset = 0; pixel < luminance.length; pixel++, offset += 4) {
    luminance[pixel] = (54 * data[offset] + 183 * data[offset + 1] + 19 * data[offset + 2]) >> 8;
  }

  const strength = Math.min(0.55, (scale - 1) * 1.5);
  const rowStride = width * 4;
  for (let y = 1; y < height - 1; y++) {
    const end = (y + 1) * width - 1;
    for (let pixel = y * width + 1; pixel < end; pixel++) {
      const offset = pixel * 4;
      const alpha = offset + 3;
      if (data[alpha] < 255 || data[alpha - 4] < 255 || data[alpha + 4] < 255 ||
          data[alpha - rowStride] < 255 || data[alpha + rowStride] < 255) continue;

      const center = luminance[pixel];
      const left = luminance[pixel - 1];
      const right = luminance[pixel + 1];
      const top = luminance[pixel - width];
      const bottom = luminance[pixel + width];
      const min = Math.min(center, left, right, top, bottom);
      const max = Math.max(center, left, right, top, bottom);
      const range = max - min;
      if (range < 6) continue;

      const detail = center - (left + right + top + bottom) / 4;
      const amount = detail * strength * Math.min(1, (range - 6) / 24);
      // Keep adjustments inside the neighboring luminance range to avoid halos.
      const lift = Math.min(max - center, 8, Math.max(min - center, -8, amount));
      data[offset] += lift;
      data[offset + 1] += lift;
      data[offset + 2] += lift;
    }
  }
}

self.onmessage = ({ data: { id, source, width, height, scale } }: MessageEvent<UpscaleRequest>) => {
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    context.imageSmoothingQuality = "high";
    const imageWidth = source.width * scale;
    const imageHeight = source.height * scale;
    context.drawImage(source, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
    const pixels = context.getImageData(0, 0, width, height);
    sharpenEdges(pixels, scale);
    context.putImageData(pixels, 0, 0);

    const bitmap = canvas.transferToImageBitmap();
    self.postMessage({ id, bitmap } satisfies UpscaleResult, { transfer: [bitmap] });
  } catch {
    self.postMessage({ id } satisfies UpscaleResult);
  } finally {
    source.close();
  }
};
