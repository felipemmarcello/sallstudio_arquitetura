import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkDist } from "../scripts/check-dist.mjs";

async function makeDist(context) {
  const dist = await mkdtemp(join(tmpdir(), "sall-check-dist-"));
  context.after(() => rm(dist, { recursive: true, force: true }));
  await mkdir(join(dist, "assets"));
  return dist;
}

test("rejeita arquivos e diretórios privados aninhados", async (context) => {
  for (const name of [".git", ".ENV.production", "backup.env", ".dev.vars", ".git-archive", ".npmrc", "app.js.map"]) {
    const dist = await makeDist(context);
    const entry = join(dist, "assets", name);
    if (name === ".git") await mkdir(entry);
    else await writeFile(entry, "fixture");
    await assert.rejects(checkDist(dist), /Entrada privada no build/);
  }
});

test("detecta padrões de credenciais sem expor seu valor", async (context) => {
  const dist = await makeDist(context);
  const synthetic = "sk-proj-" + "a".repeat(36);
  await writeFile(join(dist, "assets", "app.mjs"), JSON.stringify(synthetic));
  await assert.rejects(checkDist(dist), (error) => {
    assert.match(error.message, /chave OpenAI.*app\.mjs/);
    assert.ok(!error.message.includes(synthetic));
    return true;
  });
});

test("permite configuração pública e classes CSS", async (context) => {
  const dist = await makeDist(context);
  await writeFile(join(dist, "assets", "app.js"), '"https://portfolio.example"; "mask-linear-from-transparent";');
  await checkDist(dist);
});
