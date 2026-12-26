import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const privateName = /^(?:\.git(?:[.-].*)?|\.dev\.vars.*|\.npmrc)$/i;
const privateFile = /\.env|service.account|\.map$/i;
const textAsset = /\.(?:[cm]?js|html?|json|css|txt|xml|svg|webmanifest)$/i;
const forbidden = [
  ["chave privada", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|"private_key"\s*:/],
  ["dependência de servidor", /cloudflareaccess\.com/i],
  ["chave AWS", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["chave Google", /\bAIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/],
  ["token GitHub", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})(?![A-Za-z0-9_])/],
  ["token Slack", /\bxox[baprs]-[A-Za-z0-9-]{10,}(?![A-Za-z0-9-])/],
  ["chave Stripe", /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{12,}\b/],
  ["chave OpenAI", /\bsk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{24,}|[A-Za-z0-9]{48})(?![A-Za-z0-9_-])/],
  ["credencial configurada", /["'](?:api[_-]?key|client[_-]?secret|access[_-]?token)["']\s*:\s*["'][A-Za-z0-9_./+\-=]{20,}["']/i],
];

export async function checkDist(folder = "dist") {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, item.name);
    if (privateName.test(item.name) || privateFile.test(item.name)) {
      throw new Error(`Entrada privada no build: ${path}`);
    }
    if (item.isDirectory()) {
      await checkDist(path);
    } else if (!item.isFile()) {
      throw new Error(`Entrada não regular no build: ${path}`);
    } else if (textAsset.test(item.name)) {
      const contents = await readFile(path, "utf8");
      const match = forbidden.find(([, pattern]) => pattern.test(contents));
      if (match) throw new Error(`Possível ${match[0]} no build: ${path}`);
    }
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  await checkDist(process.argv[2]);
  console.log("Build verificado: nenhuma entrada privada ou credencial reconhecida.");
}
