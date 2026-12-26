import { writeFile } from "node:fs/promises";
import { loadEnv } from "vite";

const { VITE_SITE_URL: siteUrl } = loadEnv("production", process.cwd(), "VITE_");
if (!siteUrl) {
  await writeFile("dist/robots.txt", "User-agent: *\nDisallow: /\n");
} else {
  const site = new URL(siteUrl);
  if (site.protocol !== "https:" || site.username || site.password || site.pathname !== "/" || site.search || site.hash)
    throw new Error("VITE_SITE_URL precisa ser uma origem HTTPS, sem caminho ou credenciais.");
  const origin = site.origin;
  await writeFile("dist/robots.txt", `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nAllow: /api/media/*/original$\nSitemap: ${origin}/sitemap.xml\n`);
}
