import { defineConfig, loadEnv, type Plugin } from "vite";
import { basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { defaultSiteOrigin } from "./lib/site-mode";
import { productionMirror } from "./scripts/production-mirror";

const FOOTER_LOGO_WIDTHS = [480, 960, 1600] as const;

function optimizeStaticImages(isBuild: boolean): Plugin {
  return {
    name: "optimize-static-images",
    enforce: "pre",
    async load(id) {
      const brandSuffix = "?brand-logo";
      if (id.endsWith(brandSuffix)) {
        const source = id.slice(0, -brandSuffix.length);
        this.addWatchFile(source);
        // Both variants travel with the app so changing header contrast needs no request.
        const { data, info } = await sharp(source)
          .resize({ width: 512 })
          .webp({ lossless: true })
          .toBuffer({ resolveWithObject: true });
        return `export default ${JSON.stringify({
          src: `data:image/webp;base64,${data.toString("base64")}`,
          width: info.width,
          height: info.height,
        })};`;
      }

      const socialSuffix = "?social-icon";
      if (id.endsWith(socialSuffix)) {
        const source = id.slice(0, -socialSuffix.length);
        this.addWatchFile(source);
        const { data, info } = await sharp(source)
          .resize({
            width: 64,
            height: 64,
            fit: "contain",
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .webp({ lossless: true })
          .toBuffer({ resolveWithObject: true });
        return `export default ${JSON.stringify({
          src: `data:image/webp;base64,${data.toString("base64")}`,
          width: info.width,
          height: info.height,
        })};`;
      }

      const footerSuffix = "?footer-logo";
      if (id.endsWith(footerSuffix)) {
        const source = id.slice(0, -footerSuffix.length);
        this.addWatchFile(source);
        const name = basename(source, extname(source));
        const variants = await Promise.all(
          FOOTER_LOGO_WIDTHS.map(async (width) => {
            const { data, info } = await sharp(source)
              .resize({ width })
              .webp({ lossless: true })
              .toBuffer({ resolveWithObject: true });
            return { width: info.width, height: info.height, data };
          }),
        );
        const largest = variants[variants.length - 1];
        if (!isBuild) {
          const srcSet = variants
            .map((variant) => `data:image/webp;base64,${variant.data.toString("base64")} ${variant.width}w`)
            .join(", ");
          const src = `data:image/webp;base64,${variants[1].data.toString("base64")}`;
          return `export default ${JSON.stringify({
            src,
            srcSet,
            width: largest.width,
            height: largest.height,
          })};`;
        }
        const emitted = variants.map((variant, index) => ({
          varName: `u${index}`,
          width: variant.width,
          refId: this.emitFile({
            type: "asset",
            name: `${name}-${variant.width}.webp`,
            source: variant.data,
          }),
        }));
        const declarations = emitted
          .map(({ varName, refId }) => `const ${varName} = import.meta.ROLLUP_FILE_URL_${refId};`)
          .join("\n");
        const srcSetExpr = emitted
          .map(({ varName, width }) => `${varName} + " ${width}w"`)
          .join(' + ", " + ');
        return `${declarations}
export default {
  src: ${emitted[1].varName},
  srcSet: ${srcSetExpr},
  width: ${largest.width},
  height: ${largest.height},
};`;
      }

      return null;
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [
    optimizeStaticImages(command === "build"),
    ...(command === "serve" ? [productionMirror(loadEnv(mode, process.cwd(), "VITE_").VITE_SITE_URL || defaultSiteOrigin)] : []),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 8787, strictPort: true },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 500 },
}));
