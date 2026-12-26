export async function imageInfo(env, bytes) {
  return env.IMAGES.info(new Blob([bytes]).stream());
}

export async function reencodeImage(env, bytes, format) {
  try {
    const image = await env.IMAGES.input(new Blob([bytes]).stream())
      .output({ format, anim: false, ...(format === "image/webp" && { quality: 88 }) });
    return image.response();
  } catch (error) {
    const message = String(error);
    // The local simulator reports malformed inputs as 9523.
    if (/\b(?:9406|9412|9523)\b/.test(message)) return new Response(null, { status: 422 });
    return new Response(null, { status: 503 });
  }
}
