import { once } from "node:events";
import type { ReadableStream } from "node:stream/web";
import type { Connect, Plugin } from "vite";

const publicApi = /^\/api\/(?:revision|settings|slides|projects(?:\/[^/]+)?|galleries\/[^/]+|media\/[^/]+(?:\/[^/]+)?)\/?$/;
const forwardedHeaders = ["content-type", "cache-control", "etag", "last-modified", "x-content-type-options"];

export function productionMirror(origin: string): Plugin {
  const production = new URL(origin);
  if (production.protocol !== "https:" || production.origin + "/" !== production.href) {
    throw new Error("VITE_SITE_URL precisa ser uma origem HTTPS, sem caminho ou credenciais.");
  }

  const mirror: Connect.NextHandleFunction = async (req, res, next) => {
    const url = URL.parse(req.url ?? "/", "http://localhost");
    if (url?.pathname === "/admin") res.setHeader("X-Sallstudio-Mode", "read-only");
    if (!url || (url.pathname !== "/api" && !url.pathname.startsWith("/api/"))) return next();

    function fail(status: number, error: string) {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error }));
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return fail(405, "O localhost está em modo de consulta. Faça alterações no site publicado.");
    }
    if (!publicApi.test(url.pathname)) return fail(404, "Rota indisponível no localhost.");

    const target = new URL(production);
    target.pathname = url.pathname;
    target.search = url.search;
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once("close", cancel);
    const signal = AbortSignal.any([client.signal, AbortSignal.timeout(15000)]);
    try {
      // Always fetch anonymously and keep redirects within the local server's control.
      const etag = req.headers["if-none-match"];
      const headers = typeof etag === "string" ? { "If-None-Match": etag } : undefined;
      const upstream = await fetch(target, { redirect: "error", signal, headers });
      for (const name of forwardedHeaders) {
        const value = upstream.headers.get(name);
        if (value !== null) res.setHeader(name, value);
      }
      res.statusCode = upstream.status;
      if (req.method === "HEAD" || !upstream.body) {
        await upstream.body?.cancel();
        res.end();
        return;
      }
      for await (const chunk of upstream.body as ReadableStream<Uint8Array>) {
        if (!res.write(chunk)) await once(res, "drain", { signal });
      }
      res.end();
    } catch {
      if (res.destroyed) return;
      if (!res.headersSent) {
        for (const name of forwardedHeaders) res.removeHeader(name);
        return fail(502, "Não foi possível consultar o site publicado.");
      }
      res.destroy();
    } finally {
      res.off("close", cancel);
    }
  };

  return {
    name: "sallstudio-production-mirror",
    configureServer(server) { server.middlewares.use(mirror); },
    configurePreviewServer(server) { server.middlewares.use(mirror); },
  };
}
