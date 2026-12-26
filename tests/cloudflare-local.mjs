import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { createPasswordSalt, derivePasswordKey } from "../lib/auth-password.mjs";
import { testPassword } from "../scripts/admin-password.mjs";

const origin = "http://127.0.0.1:8796";
let sessionCookie = "";
async function call(path, { method = "GET", value, status = 200, requestOrigin = origin, cookie = sessionCookie, headers = {} } = {}) {
  const binary = Buffer.isBuffer(value);
  const reply = await fetch(origin + path, {
    method, redirect: "manual",
    headers: { ...headers, Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}),
      ...(value === undefined ? {} : { "Content-Type": binary ? "image/webp" : "application/json" }) },
    body: value === undefined ? undefined : binary ? value : JSON.stringify(value),
  });
  const data = reply.headers.get("Content-Type")?.includes("json") ? await reply.json() : await reply.arrayBuffer();
  assert.equal(reply.status, status, method + " " + path + " " + JSON.stringify(data));
  return { data, reply };
}

const project = randomUUID();
const photo = randomUUID();
const otherPhoto = randomUUID();
const projectPath = "/api/admin/projects/" + project;
const viewsPath = "/api/projects/" + project + "/views";
const clearPath = projectPath + "/views";
const viewCount = async () => (await call("/api/admin/projects")).data.find(({ id }) => id === project).view_count;
const mediaPath = "/api/admin/media/" + photo;
const otherMediaPath = "/api/admin/media/" + otherPhoto;
const publicFile = "/api/media/" + photo + "/original";
const webpFixture = (width, height) => sharp({
  create: { width, height, channels: 3, background: "#774466" },
}).webp().toBuffer();
const original = await webpFixture(360, 180);
const variant = await webpFixture(320, 160);

function put(path, value, status) { return call(path, { method: "PUT", value, status }); }
function patch(path, value, status) { return call(path, { method: "PATCH", value, status }); }

const homePage = await call("/");
assert.equal(homePage.reply.headers.get("x-content-type-options"), "nosniff");
assert.equal(homePage.reply.headers.get("x-frame-options"), "DENY");
assert.equal(homePage.reply.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
assert.match(homePage.reply.headers.get("permissions-policy"), /camera=\(\)/);
assert.equal(homePage.reply.headers.get("cross-origin-opener-policy"), "same-origin-allow-popups");
assert.match(homePage.reply.headers.get("content-security-policy"), /frame-ancestors 'none'/);
const fontAsset = await call("/fonts/urbanist/Urbanist-VariableFont_wght.ttf");
assert.equal(fontAsset.reply.headers.get("cache-control"), "public, max-age=31536000, immutable");
await call("/sobre-nos");
const unauthenticated = await call("/admin/projetos/novo", { status: 302 });
assert.match(unauthenticated.reply.headers.get("location"), /\/admin\/login$/);
assert.equal(unauthenticated.reply.headers.get("referrer-policy"), "no-referrer");
assert.equal(unauthenticated.reply.headers.get("cache-control"), "no-store");
const adminPost = await call("/admin/login", { method: "POST", status: 405 });
assert.equal(adminPost.reply.headers.get("allow"), "GET, HEAD");
await call("/admin/login", { method: "HEAD", status: 200 });
const signInPage = await call("/admin/login");
assert.match(signInPage.reply.headers.get("content-security-policy"), /frame-src 'none'/);
assert.match(signInPage.reply.headers.get("content-security-policy"), /worker-src 'self'/);
assert.match(signInPage.reply.headers.get("content-security-policy"), /frame-ancestors 'none'/);
assert.equal(signInPage.reply.headers.get("x-frame-options"), "DENY");
assert.equal(signInPage.reply.headers.get("x-content-type-options"), "nosniff");
assert.equal(signInPage.reply.headers.get("referrer-policy"), "no-referrer");
assert.match(signInPage.reply.headers.get("permissions-policy"), /camera=\(\)/);
assert.equal(signInPage.reply.headers.get("cross-origin-opener-policy"), "same-origin");
assert.equal(signInPage.reply.headers.get("cross-origin-resource-policy"), "same-origin");
assert.equal(signInPage.reply.headers.get("strict-transport-security"), null);
assert.equal(signInPage.reply.headers.get("cache-control"), "no-store");
const missingProjectPage = await call("/projetos/projeto-inexistente", { status: 404 });
assert.equal(missingProjectPage.reply.headers.get("cache-control"), "no-cache");
assert.equal(missingProjectPage.reply.headers.get("x-content-type-options"), "nosniff");
assert.equal(missingProjectPage.reply.headers.get("x-frame-options"), "DENY");
assert.equal(missingProjectPage.reply.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
assert.equal(missingProjectPage.reply.headers.get("cross-origin-opener-policy"), "same-origin-allow-popups");
assert.match(missingProjectPage.reply.headers.get("content-security-policy"), /frame-ancestors 'none'/);
const missingApi = await call("/api/rota-inexistente", { status: 404 });
assert.equal(missingApi.reply.headers.get("x-content-type-options"), "nosniff");
assert.equal(missingApi.reply.headers.get("x-frame-options"), "DENY");
assert.equal(missingApi.reply.headers.get("referrer-policy"), "no-referrer");
assert.equal(missingApi.reply.headers.get("cross-origin-resource-policy"), "same-origin");
await call("/api/admin/session", { headers: { "Sec-Fetch-Site": "cross-site" }, status: 403 });
await call("/api/admin/session", { headers: { "Sec-Fetch-Site": "same-site" }, status: 403 });
await call("/api/admin/session", { headers: { "Sec-Fetch-Site": "same-origin" }, status: 401 });
await call("/api/admin/session", { status: 401 });
await call("/api/admin/acessos", { status: 401 });
await call("/api/admin/acessos", { method: "POST", value: {}, status: 401 });
const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const ownerEmail = config.vars.ADMIN_EMAIL;
assert.deepEqual((await call("/api/admin/login")).data, { email_only: false });
await call("/api/admin/login", { method: "POST", value: { email: ownerEmail }, status: 400 });
const memberEmail = "membro@sallstudio.test";
const getSalt = async (email) => (await call("/api/admin/login/salt", { method: "POST", value: { email } })).data.salt;
const { reply: anonymousAccess } = await call("/admin/acessos", { status: 302 });
assert.match(anonymousAccess.headers.get("location"), /\/admin\/login$/);
const salt = await getSalt(ownerEmail);
assert.match(salt, /^[A-Za-z0-9_-]{32}$/);
const password_key = await derivePasswordKey(testPassword, salt);
const credentials = { email: ownerEmail, password_key };
await call("/api/admin/ativar", { method: "POST", value: { password_key }, status: 401 });
await call("/api/admin/login", { method: "POST", value: credentials, requestOrigin: "https://example.com", status: 401 });
await call("/api/admin/login", { method: "POST", value: { ...credentials, password_key: await derivePasswordKey("senha errada", salt) }, status: 401 });
const login = await call("/api/admin/login", { method: "POST", value: credentials });
assert.match(login.reply.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
sessionCookie = login.reply.headers.get("set-cookie").split(";")[0];
await call("/admin/projetos/novo");
const session = await call("/api/admin/session");
assert.deepEqual(session.data, { email: ownerEmail, can_manage_access: true });
await call("/admin/acessos");
assert.deepEqual((await call("/api/admin/acessos")).data, [{ email: ownerEmail, disabled: false }]);

const fakeSalt = await getSalt(memberEmail);
assert.match(fakeSalt, /^[A-Za-z0-9_-]{32}$/);
assert.equal(await getSalt(memberEmail.toUpperCase()), fakeSalt);
const memberPassword = "Senha-local-de-conta-convidada";
const memberSalt = createPasswordSalt();
const memberKey = await derivePasswordKey(memberPassword, memberSalt);
const newAccount = { email: memberEmail.toUpperCase(), salt: memberSalt, password_key: memberKey };
await call("/api/admin/acessos", { method: "POST", value: newAccount, requestOrigin: "https://example.com", status: 401 });
await call("/api/admin/acessos", { method: "POST", value: { ...newAccount, salt: "inválido" }, status: 400 });
await call("/api/admin/acessos", { method: "POST", value: { ...newAccount, can_manage_access: true }, status: 400 });
assert.deepEqual((await call("/api/admin/acessos", { method: "POST", value: newAccount, status: 201 })).data,
  { email: memberEmail, disabled: false });
await call("/api/admin/acessos", { method: "POST", value: { ...newAccount, email: ownerEmail }, status: 409 });
await call("/api/admin/acessos", { method: "POST", value: { ...newAccount, email: memberEmail }, status: 409 });
assert.deepEqual((await call("/api/admin/acessos")).data,
  [{ email: ownerEmail, disabled: false }, { email: memberEmail, disabled: false }]);
assert.equal(await getSalt(memberEmail), memberSalt);
assert.notEqual(memberSalt, salt);
assert.notEqual(memberSalt, fakeSalt);
await call("/api/admin/login", { method: "POST", value: { email: memberEmail, password_key }, status: 401 });
const memberLogin = await call("/api/admin/login", { method: "POST", value: { email: memberEmail, password_key: memberKey } });
const memberCookie = memberLogin.reply.headers.get("set-cookie").split(";")[0];
assert.deepEqual((await call("/api/admin/session", { cookie: memberCookie })).data,
  { email: memberEmail, can_manage_access: false });
await call("/admin", { cookie: memberCookie });
await call("/api/admin/projects", { cookie: memberCookie });
const { reply: memberAccess } = await call("/admin/acessos", { cookie: memberCookie, status: 302 });
assert.match(memberAccess.headers.get("location"), /\/admin$/);
await call("/api/admin/acessos", { cookie: memberCookie, status: 403 });
await call("/api/admin/acessos", { method: "POST", value: { ...newAccount, email: "outra@sallstudio.test" }, cookie: memberCookie, status: 403 });
await call("/api/admin/acessos", { method: "PATCH", value: { email: memberEmail }, cookie: memberCookie, status: 403 });
await call("/api/admin/acessos", { method: "PATCH", value: { email: memberEmail }, requestOrigin: "https://example.com", status: 401 });
await patch("/api/admin/acessos", { email: ownerEmail }, 409);
assert.deepEqual((await patch("/api/admin/acessos", { email: memberEmail })).data, { email: memberEmail, disabled: true });
assert.deepEqual((await patch("/api/admin/acessos", { email: memberEmail })).data, { email: memberEmail, disabled: true });
await call("/api/admin/session", { cookie: memberCookie, status: 401 });
await call("/api/admin/projects", { cookie: memberCookie, status: 401 });
await call("/api/admin/login", { method: "POST", value: { email: memberEmail, password_key: memberKey }, status: 401 });

const form = {
  title: "Prévia de integração " + project.slice(0, 8), category: "casas",
  description: "Projeto local para validar o ciclo editorial.", location: "São Paulo",
  year: 2026, area: "120 m²", architects: "Sall Studio", photography: "",
  technical_fields: [{ label: "Fase", value: "Estudo" }], cover_id: null,
};
const revisionBefore = (await call("/api/revision")).data.revision;
const created = (await put(projectPath, { ...form, featured: true })).data;
assert.equal("featured" in created, false);
assert.equal(created.published, false);
assert.equal(created.version, 1);
assert.deepEqual(created.images, []);
assert.match(created.created_at, /^\d{4}-\d{2}-\d{2}T/);
const publicPath = "/projetos/" + created.category + "/" + created.slug;
const detailPath = "/api/projects/" + created.slug;
const sitemap = async () => Buffer.from((await call("/sitemap.xml")).data).toString("utf8");
let saved = created;
async function edit(fields, gallery, { published = saved.published, version = saved.version, status = 200 } = {}) {
  const result = await patch(projectPath, { fields, gallery, published, version }, status);
  if (status === 200) saved = result.data;
  return result;
}

try {
  assert.equal((await put(projectPath, form)).data.id, project);
  await call(viewsPath, { method: "POST", cookie: "", status: 404 });
  assert.equal(await viewCount(), 0);
  for (const category of ["apartamentos", "comerciais", "paisagismo"]) {
    assert.equal((await edit({ ...form, category }, [])).data.category, category);
  }
  for (const category of ["arquitetura", "outros"]) {
    await edit({ ...form, category }, [], { status: 400 });
  }
  await edit(form, [], { published: true, status: 409 });
  await call(detailPath, { status: 404 });
  await call(publicPath, { status: 404 });
  assert.ok(!(await sitemap()).includes(publicPath));
  await call(projectPath, { cookie: "", status: 401 });
  await call(projectPath, { method: "PATCH", value: form, requestOrigin: "https://example.com", status: 401 });
  await patch("/api/admin/settings/paginas", { about_text: "Teste" }, 404);
  const displayPath = "/api/admin/settings/projetos";
  await patch(displayPath, { show_project_descriptions: "false" }, 400);
  for (const visible of [false, true]) {
    await patch(displayPath, { show_project_descriptions: visible });
    assert.equal((await call("/api/settings")).data.show_project_descriptions, visible);
    assert.equal((await call("/api/admin/settings")).data.show_project_descriptions, visible);
  }
  const contacts = { whatsapp: "5515999999999", instagram: "https://instagram.com/studio", email: "contato@example.com", facebook: "https://www.facebook.com/studio", facebook_name: "Studio de arquitetura" };
  await patch("/api/admin/settings/contatos", { ...contacts, email: "invalido" }, 400);
  await patch("/api/admin/settings/contatos", { ...contacts, facebook: "https://example.com/" }, 400);
  await patch("/api/admin/settings/contatos", contacts);
  const publicSettings = (await call("/api/settings")).data;
  assert.equal(publicSettings.email, contacts.email);
  assert.equal(publicSettings.facebook, contacts.facebook);
  assert.equal(publicSettings.facebook_name, contacts.facebook_name);
  await patch("/api/admin/settings/identidade",
    { project_card_logo_size: 110, project_card_logo_position_x: 50, project_card_logo_position_y: 50, favicon_id: randomUUID() }, 409);

  // Validação completa da imagem configurável do rodapé (upload PNG, tamanho/posição, visibilidade e remoção).
  const footerPhoto = randomUUID();
  const footerMediaPath = "/api/admin/media/" + footerPhoto;
  const footerPublicFile = "/api/media/" + footerPhoto + "/original";
  const footerPng = await sharp({
    create: { width: 400, height: 100, channels: 4, background: { r: 233, g: 220, b: 203, alpha: 1 } },
  }).png().toBuffer();
  const footerVariant = await webpFixture(320, 80);
  const baseIdentity = {
    favicon_id: null,
    project_card_logo_id: null,
    project_card_logo_size: 110,
    project_card_logo_position_x: 50,
    project_card_logo_position_y: 50,
    footer_logo_id: null,
    footer_logo_visible: true,
    footer_logo_size: 100,
    footer_logo_position_x: 50,
    footer_logo_position_y: 50,
  };
  await patch("/api/admin/settings/identidade", { ...baseIdentity, footer_logo_size: 5 }, 400);
  await patch("/api/admin/settings/identidade", { ...baseIdentity, footer_logo_position_x: 101 }, 400);
  await patch("/api/admin/settings/identidade", { ...baseIdentity, footer_logo_id: randomUUID() }, 409);

  await put(footerMediaPath, { kind: "footer_logo", project_id: null, width: 400, height: 100 });
  await call(footerMediaPath + "/original", {
    method: "PUT",
    value: footerPng,
    headers: { "Content-Type": "image/png" },
  });
  await put(footerMediaPath + "/320", footerVariant);
  await call(footerMediaPath + "/complete", { method: "POST" });
  await call(footerPublicFile, { status: 404 });

  await patch("/api/admin/settings/identidade", {
    ...baseIdentity,
    footer_logo_id: footerPhoto,
    footer_logo_visible: true,
    footer_logo_size: 85,
    footer_logo_position_x: 42,
    footer_logo_position_y: 60,
  });
  const settingsWithFooter = (await call("/api/settings")).data;
  assert.equal(settingsWithFooter.footer_logo_id, footerPhoto);
  assert.equal(settingsWithFooter.footer_logo_visible, true);
  assert.equal(settingsWithFooter.footer_logo_size, 85);
  assert.equal(settingsWithFooter.footer_logo_position_x, 42);
  assert.equal(settingsWithFooter.footer_logo_position_y, 60);
  const footerPublicReply = await call(footerPublicFile);
  assert.equal(footerPublicReply.reply.headers.get("Content-Type"), "image/png");
  await call(footerMediaPath, { method: "DELETE", status: 409 });

  await patch("/api/admin/settings/identidade", {
    ...baseIdentity,
    footer_logo_id: null,
    footer_logo_visible: false,
  });
  const settingsWithoutFooter = (await call("/api/settings")).data;
  assert.equal(settingsWithoutFooter.footer_logo_id, null);
  assert.equal(settingsWithoutFooter.footer_logo_visible, false);
  await call(footerPublicFile, { status: 404 });
  await call(footerMediaPath, { status: 404 });
  await patch("/api/admin/settings/identidade", baseIdentity);

  // Foto conjunta dos arquitetos foi removida do painel e do banco; apenas os retratos individuais são aceitos.
  await put("/api/admin/media/" + randomUUID(), { kind: "portrait", project_id: null, width: 320, height: 160 }, 400);
  await patch("/api/admin/settings/arquitetos", { portrait_id: null, guilherme_portrait_id: null, anna_portrait_id: null }, 400);
  const architectPhoto = randomUUID();
  const architectMediaPath = "/api/admin/media/" + architectPhoto;
  const architectPublicFile = "/api/media/" + architectPhoto + "/original";
  await put(architectMediaPath, { kind: "portrait_guilherme", project_id: null, width: 320, height: 160 });
  await put(architectMediaPath + "/original", variant);
  await call(architectMediaPath + "/complete", { method: "POST" });
  await patch("/api/admin/settings/arquitetos", { guilherme_portrait_id: architectPhoto, anna_portrait_id: null });
  const settingsWithArchitect = (await call("/api/settings")).data;
  assert.equal("portrait_id" in settingsWithArchitect, false);
  assert.equal(settingsWithArchitect.guilherme_portrait_id, architectPhoto);
  await call(architectPublicFile);
  await patch("/api/admin/settings/arquitetos", { guilherme_portrait_id: null, anna_portrait_id: null });
  await call(architectPublicFile, { status: 404 });
  await call(architectMediaPath, { status: 404 });

  const photoInput = { kind: "project", project_id: project, width: 360, height: 180 };
  await call(mediaPath, { method: "PUT", value: photoInput, cookie: "", status: 401 });
  await put(mediaPath, photoInput);
  await put(mediaPath + "/original", Buffer.from("tipo incorreto"), 415);
  await put(mediaPath + "/original", original.subarray(0, 16), 422);
  await put(mediaPath + "/original", variant, 422);
  await put(mediaPath + "/original", original);
  await put(mediaPath + "/original", original);
  await call(mediaPath + "/complete", { method: "POST", status: 409 });
  await put(mediaPath + "/320", await webpFixture(320, 161), 422);
  await put(mediaPath + "/320", variant);
  await call(mediaPath + "/complete", { method: "POST" });
  await call(mediaPath + "/complete", { method: "POST" });
  await call(mediaPath + "/original");
  await call(publicFile, { status: 404 });
  assert.deepEqual((await call(projectPath)).data.images, []);

  const initialFields = { ...form, cover_id: photo };
  await edit(initialFields, [photo], { published: true });
  assert.equal((await call(detailPath)).data.cover_id, photo);
  assert.ok((await call("/api/projects?category=casas")).data.some(({ id, cover }) =>
    id === project && cover.srcSet.includes("320w")));
  assert.ok((await call("/api/projects?category=apartamentos")).data.every(({ id }) => id !== project));
  assert.ok((await sitemap()).includes(publicPath));
  const canonical = await call("/projetos/" + created.slug + "?origem=link", { status: 308 });
  assert.equal(canonical.reply.headers.get("location"), origin + publicPath + "?origem=link");
  assert.equal(canonical.reply.headers.get("cache-control"), "no-store");

  const revision = (await call("/api/revision")).data.revision;
  assert.equal((await call(detailPath)).data.view_count, undefined);
  assert.equal((await call("/api/projects")).data.find(({ id }) => id === project).view_count, undefined);
  assert.equal(await viewCount(), 0);
  await call(viewsPath, { method: "POST", cookie: "", headers: { "Sec-Fetch-Site": "cross-site" }, status: 403 });
  await call(viewsPath, { method: "POST", requestOrigin: "https://example.com", status: 401 });
  await Promise.all([1, 2].map(() => call(viewsPath, { method: "POST", cookie: "", headers: { "Sec-Fetch-Site": "same-origin" } })));
  const clearWeek = { method: "DELETE", value: { period: "1w" } };
  await call(clearPath, { ...clearWeek, cookie: "", status: 401 });
  await call(clearPath, { ...clearWeek, requestOrigin: "https://example.com", status: 401 });
  await call(clearPath, { ...clearWeek, value: { period: "all" }, status: 400 });
  await call(`/api/admin/projects/${randomUUID()}/views`, { ...clearWeek, status: 404 });
  assert.equal(await viewCount(), 2);
  assert.deepEqual((await call(clearPath, clearWeek)).data, { view_count: 0, cleared: true });
  assert.deepEqual((await call(clearPath, clearWeek)).data, { view_count: 0, cleared: false });
  for (const period of ["1m", "3m", "6m", "12m"]) {
    await call(viewsPath, { method: "POST", cookie: "" });
    assert.equal(await viewCount(), 1);
    assert.deepEqual((await call(clearPath, { method: "DELETE", value: { period } })).data,
      { view_count: 0, cleared: true });
  }
  await call(viewsPath, { method: "POST", cookie: "" });
  assert.equal((await call("/api/revision")).data.revision, revision);
  const otherPublicFile = "/api/media/" + otherPhoto + "/original";
  await put(otherMediaPath, { ...photoInput, width: 320, height: 160 });
  await put(otherMediaPath + "/original", variant);
  await call(otherMediaPath + "/complete", { method: "POST" });
  await call(otherPublicFile, { status: 404 });
  assert.deepEqual((await call(detailPath)).data.images.map(({ id }) => id), [photo]);
  assert.equal((await call("/api/revision")).data.revision, revision);
  await call(mediaPath, { method: "DELETE", status: 409 });

  const gallery = [otherPhoto, photo];
  const staleVersion = saved.version;
  const editedFields = { ...initialFields, title: "Projeto & jardim <interno>", description: 'Luz & planos "naturais".',
    cover_id: otherPhoto, slideshow_image_ids: [otherPhoto] };
  await edit(editedFields, [otherPhoto, otherPhoto], { status: 400 });
  await edit(editedFields, [otherPhoto, photo, randomUUID()], { status: 409 });
  await edit({ ...editedFields, slideshow_image_ids: [randomUUID()] }, gallery, { status: 409 });
  assert.equal((await call(detailPath)).data.title, form.title);
  assert.deepEqual((await call(detailPath)).data.images.map(({ id }) => id), [photo]);

  await edit(editedFields, gallery);
  assert.equal(saved.slug, created.slug);
  assert.equal(saved.version, staleVersion + 1);
  await edit(initialFields, [photo], { version: staleVersion, status: 412 });
  const detail = (await call(detailPath)).data;
  assert.equal(detail.title, editedFields.title);
  assert.equal(detail.cover_id, otherPhoto);
  assert.deepEqual(detail.images.map(({ id }) => id), gallery);
  assert.match(detail.images[1].source.srcSet, /320w/);
  const slideshow = (await call("/api/slides")).data.filter(({ href }) => href === publicPath);
  assert.equal(slideshow.length, 1);
  assert.equal(slideshow[0].source.src, otherPublicFile);
  const publicGallery = (await call("/api/galleries/" + project)).data;
  assert.deepEqual(publicGallery.map((item) => item.id), gallery);
  const pageReply = await call(publicPath);
  assert.equal(pageReply.reply.headers.get("cache-control"), "no-cache");
  assert.equal(pageReply.reply.headers.get("x-content-type-options"), "nosniff");
  assert.equal(pageReply.reply.headers.get("x-frame-options"), "DENY");
  assert.equal(pageReply.reply.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(pageReply.reply.headers.get("cross-origin-opener-policy"), "same-origin-allow-popups");
  assert.match(pageReply.reply.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const page = Buffer.from(pageReply.data).toString("utf8");
  assert.ok(page.includes("<title>Projeto &amp; jardim &lt;interno&gt; | Sall Studio</title>"));
  assert.ok(page.includes('name="description" content="Luz &amp; planos &quot;naturais&quot;.">'));
  assert.ok(page.includes('property="og:image" content="' + origin + otherPublicFile + '">'));

  const sitemapReply = await call("/sitemap.xml");
  assert.equal(sitemapReply.reply.headers.get("x-content-type-options"), "nosniff");
  assert.equal(sitemapReply.reply.headers.get("x-frame-options"), "DENY");
  assert.equal(sitemapReply.reply.headers.get("referrer-policy"), "strict-origin-when-cross-origin");

  const image = await call(publicFile);
  assert.equal(image.reply.headers.get("Content-Type"), "image/webp");
  assert.equal(image.reply.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(image.reply.headers.get("Referrer-Policy"), "no-referrer");
  assert.equal(image.reply.headers.get("Cross-Origin-Resource-Policy"), null);
  const imageMetadata = await sharp(Buffer.from(image.data)).metadata();
  assert.deepEqual([imageMetadata.width, imageMetadata.height], [360, 180]);
  assert.equal(image.reply.headers.get("Cache-Control"), "private, no-cache");
  const etag = image.reply.headers.get("etag");
  assert.ok(etag);
  const cached = await call(publicFile, { status: 304, headers: { "If-None-Match": etag } });
  assert.equal(cached.data.byteLength, 0);
  assert.equal(cached.reply.headers.get("etag"), etag);
  const headImage = await call(publicFile, { method: "HEAD" });
  assert.equal(headImage.data.byteLength, 0);
  assert.equal(headImage.reply.headers.get("Content-Type"), "image/webp");
  assert.equal(headImage.reply.headers.get("Cache-Control"), "private, no-cache");
  assert.equal(headImage.reply.headers.get("etag"), etag);
  const headCached = await call(publicFile, { method: "HEAD", status: 304, headers: { "If-None-Match": etag } });
  assert.equal(headCached.data.byteLength, 0);
  assert.equal(headCached.reply.headers.get("etag"), etag);
  const adminImage = await call(mediaPath + "/original");
  assert.equal(adminImage.reply.headers.get("Cache-Control"), "no-store");
  assert.equal(adminImage.reply.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
  const adminHeadImage = await call(mediaPath + "/original", { method: "HEAD" });
  assert.equal(adminHeadImage.data.byteLength, 0);
  assert.equal(adminHeadImage.reply.headers.get("Content-Type"), "image/webp");
  assert.equal(adminHeadImage.reply.headers.get("Cache-Control"), "no-store");
  assert.equal(adminHeadImage.reply.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
  assert.match((await call("/api/media/" + photo)).data.srcSet, /320w/);

  // Keeping the previous media visible until the whole edit is saved also applies to removals.
  await call(mediaPath, { method: "DELETE", status: 409 });
  await edit(editedFields, [otherPhoto]);
  await call(publicFile, { status: 404, headers: { "If-None-Match": etag } });
  await call(mediaPath, { status: 404 });

  const otherEtag = (await call(otherPublicFile)).reply.headers.get("etag");
  await edit(editedFields, [otherPhoto], { published: false });
  await call(viewsPath, { method: "POST", cookie: "", status: 404 });
  assert.equal(await viewCount(), 1);
  await call(otherPublicFile, { status: 404, headers: { "If-None-Match": otherEtag } });
  await call(detailPath, { status: 404 });
  await call(publicPath, { status: 404 });
  assert.ok(!(await sitemap()).includes(publicPath));
  assert.ok((await call("/api/revision")).data.revision > revisionBefore);
  // Deleting a published project still detaches its cover.
  await edit(editedFields, [otherPhoto], { published: true });
} finally {
  await call(projectPath, { method: "DELETE" });
}

await call(publicFile, { status: 404 });
await call(projectPath, { status: 404 });
await call(viewsPath, { method: "POST", cookie: "", status: 404 });
await put(projectPath, form);
assert.equal(await viewCount(), 0);
await call(projectPath, { method: "DELETE" });

// Validação completa da ficha técnica configurável por categoria e sincronização em projetos já registrados.
const initialTechnicalFields = (await call("/api/settings")).data.category_technical_fields;
assert.deepEqual(initialTechnicalFields.casas.map((field) => field.label), ["Arquitetura", "Interiores", "Paisagismo", "Localização", "Ano"]);
assert.deepEqual(initialTechnicalFields.paisagismo.map((field) => field.label), ["Arquitetura", "Interiores", "Localização", "Ano"]);
assert.equal(initialTechnicalFields.comerciais[1].kind, "choice");
assert.equal(initialTechnicalFields.comerciais[1].label, "Interiores");
assert.deepEqual(initialTechnicalFields.comerciais[1].options, ["Interiores", "Paisagismo"]);
assert.deepEqual((await call("/api/admin/settings")).data.category_technical_fields, initialTechnicalFields);

await patch("/api/admin/settings/ficha-tecnica", {
  category_technical_fields: {
    ...initialTechnicalFields,
    casas: [...initialTechnicalFields.casas, { id: "dup", kind: "fixed", label: "interiores" }],
  },
}, 400);
await patch("/api/admin/settings/ficha-tecnica", {
  category_technical_fields: {
    ...initialTechnicalFields,
    comerciais: [
      ...initialTechnicalFields.comerciais.slice(0, 1),
      { id: "comercial_credito", kind: "choice", label: "Interiores", options: ["Interiores", "Paisagismo", "interiores"] },
      ...initialTechnicalFields.comerciais.slice(2),
    ],
  },
}, 400);
await patch("/api/admin/settings/ficha-tecnica", {
  category_technical_fields: {
    ...initialTechnicalFields,
    comerciais: [
      ...initialTechnicalFields.comerciais.slice(0, 1),
      { id: "comercial_credito", kind: "choice", label: "Interiores", options: ["Interiores"] },
      ...initialTechnicalFields.comerciais.slice(2),
    ],
  },
}, 400);
await patch("/api/admin/settings/ficha-tecnica", {
  category_technical_fields: {
    ...initialTechnicalFields,
    apartamentos: [
      ...initialTechnicalFields.apartamentos.slice(0, 3),
      { id: "year", builtin: "year", kind: "choice", label: "Ano", options: ["Ano", "Entrega"] },
    ],
  },
}, 400);

const casaSyncId = randomUUID();
const comercial1Id = randomUUID();
const comercial2Id = randomUUID();
const comercial3Id = randomUUID();
const aptoControlId = randomUUID();
const paisagismoSyncId = randomUUID();
try {
  const casaSync = (await put("/api/admin/projects/" + casaSyncId, {
    ...form,
    title: "Casa Ficha Sync",
    category: "casas",
    architects: "Sall Studio",
    location: "Sorocaba",
    year: 2025,
    technical_fields: [
      { label: "Interiores", value: "Anna Beatriz" },
      { label: "Paisagismo", value: "Jardim Sul" },
    ],
  })).data;
  const com1 = (await put("/api/admin/projects/" + comercial1Id, {
    ...form,
    title: "Comercial Interiores Sync",
    category: "comerciais",
    technical_fields: [{ label: "Interiores", value: "Equipe A" }],
  })).data;
  const com2 = (await put("/api/admin/projects/" + comercial2Id, {
    ...form,
    title: "Comercial Paisagismo Sync",
    category: "comerciais",
    technical_fields: [{ label: "Paisagismo", value: "Equipe B" }],
  })).data;
  const com3 = (await put("/api/admin/projects/" + comercial3Id, {
    ...form,
    title: "Comercial Terceira Opcao Sync",
    category: "comerciais",
    technical_fields: [{ label: "Iluminação", value: "Equipe C" }],
  })).data;
  const aptoControl = (await put("/api/admin/projects/" + aptoControlId, {
    ...form,
    title: "Apto Controle Sync",
    category: "apartamentos",
    technical_fields: [{ label: "Interiores", value: "Sem alteração" }],
  })).data;
  const paisagismoSync = (await put("/api/admin/projects/" + paisagismoSyncId, {
    ...form,
    title: "Paisagismo Legado Sync",
    category: "paisagismo",
    technical_fields: [{ label: "Paisagismo", value: "Equipe Legada" }],
  })).data;

  const revBeforeFields = (await call("/api/revision")).data.revision;
  const customizedFields = {
    casas: [
      { id: "architects", builtin: "architects", kind: "fixed", label: "Projeto arquitetônico" },
      { id: "paisagismo", kind: "fixed", label: "Paisagismo" },
      { id: "interiores", kind: "fixed", label: "Design de Interiores" },
      { id: "iluminacao", kind: "fixed", label: "Iluminação" },
      { id: "location", builtin: "location", kind: "fixed", label: "Cidade" },
      { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
    ],
    apartamentos: initialTechnicalFields.apartamentos,
    comerciais: [
      { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
      {
        id: "comercial_credito",
        kind: "choice",
        label: "Design Interno",
        options: ["Design Interno", "Área Verde", "Iluminação", "Consultoria"],
      },
      { id: "midia", kind: "choice", label: "Fotografia", options: ["Fotografia", "Vídeo", "Drone"] },
      { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
      { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
    ],
    paisagismo: [
      { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
      { id: "interiores", kind: "fixed", label: "Crédito Interno" },
      { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
      { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
    ],
  };

  const savedSync = (await patch("/api/admin/settings/ficha-tecnica", {
    category_technical_fields: customizedFields,
  })).data;
  assert.equal(savedSync.affectedProjects, 5);
  assert.equal(savedSync.updatedProjects, 5);
  assert.ok((await call("/api/revision")).data.revision > revBeforeFields);

  const casaAfter = (await call("/api/admin/projects/" + casaSyncId)).data;
  assert.equal(casaAfter.version, casaSync.version + 1);
  assert.deepEqual(casaAfter.technical_fields, [
    { field_id: "paisagismo", label: "Paisagismo", value: "Jardim Sul" },
    { field_id: "interiores", label: "Design de Interiores", value: "Anna Beatriz" },
  ]);

  const com1After = (await call("/api/admin/projects/" + comercial1Id)).data;
  const com2After = (await call("/api/admin/projects/" + comercial2Id)).data;
  const com3After = (await call("/api/admin/projects/" + comercial3Id)).data;
  assert.equal(com1After.version, com1.version + 1);
  assert.equal(com2After.version, com2.version + 1);
  assert.equal(com3After.version, com3.version + 1);
  assert.deepEqual(com1After.technical_fields, [{ field_id: "comercial_credito", label: "Design Interno", value: "Equipe A" }]);
  assert.deepEqual(com2After.technical_fields, [{ field_id: "comercial_credito", label: "Área Verde", value: "Equipe B" }]);
  assert.deepEqual(com3After.technical_fields, [{ field_id: "comercial_credito", label: "Iluminação", value: "Equipe C" }]);

  const paisagismoAfter = (await call("/api/admin/projects/" + paisagismoSyncId)).data;
  assert.equal(paisagismoAfter.version, paisagismoSync.version + 1);
  assert.deepEqual(paisagismoAfter.technical_fields, [{ field_id: "interiores", label: "Crédito Interno", value: "Equipe Legada" }]);

  // Categoria não alterada deve permanecer intacta.
  const aptoAfter = (await call("/api/admin/projects/" + aptoControlId)).data;
  assert.equal(aptoAfter.version, aptoControl.version);
  assert.deepEqual(aptoAfter.technical_fields, [{ label: "Interiores", value: "Sem alteração" }]);

  // Renomear a 3ª opção ("Iluminação" -> "Luminotécnica"), reordenar opções e remover opção intermediária sem perder a 3ª opção.
  // Converter Arquitetura (builtin) em seleção com 3 opções e remover Paisagismo/Localização/Ano em Casas atualiza o projeto existente.
  const secondUpdate = {
    ...customizedFields,
    comerciais: [
      { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
      {
        id: "comercial_credito",
        kind: "choice",
        label: "Área Verde",
        options: ["Área Verde", "Design Interno", "Luminotécnica"],
      },
      { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
      { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
    ],
    casas: [
      { id: "architects", kind: "choice", label: "Arquitetura", options: ["Arquitetura", "Consultoria", "Urbanismo"] },
      { id: "interiores", kind: "fixed", label: "Design de Interiores" },
    ],
  };
  await patch("/api/admin/settings/ficha-tecnica", { category_technical_fields: secondUpdate });

  const com1Swapped = (await call("/api/admin/projects/" + comercial1Id)).data;
  const com2Swapped = (await call("/api/admin/projects/" + comercial2Id)).data;
  const com3Renamed = (await call("/api/admin/projects/" + comercial3Id)).data;
  assert.deepEqual(com1Swapped.technical_fields, [{ field_id: "comercial_credito", label: "Design Interno", value: "Equipe A" }]);
  assert.deepEqual(com2Swapped.technical_fields, [{ field_id: "comercial_credito", label: "Área Verde", value: "Equipe B" }]);
  assert.deepEqual(com3Renamed.technical_fields, [{ field_id: "comercial_credito", label: "Luminotécnica", value: "Equipe C" }]);

  // Remover a 2ª opção ("Design Interno") faz o projeto com "Design Interno" cair para a 1ª opção ("Área Verde"), mantendo "Luminotécnica".
  const thirdUpdate = {
    ...secondUpdate,
    comerciais: [
      { id: "architects", builtin: "architects", kind: "fixed", label: "Arquitetura" },
      {
        id: "comercial_credito",
        kind: "choice",
        label: "Área Verde",
        options: ["Área Verde", "Luminotécnica"],
      },
      { id: "location", builtin: "location", kind: "fixed", label: "Localização" },
      { id: "year", builtin: "year", kind: "fixed", label: "Ano" },
    ],
  };
  await patch("/api/admin/settings/ficha-tecnica", { category_technical_fields: thirdUpdate });
  assert.deepEqual((await call("/api/admin/projects/" + comercial1Id)).data.technical_fields, [
    { field_id: "comercial_credito", label: "Área Verde", value: "Equipe A" },
  ]);
  assert.deepEqual((await call("/api/admin/projects/" + comercial3Id)).data.technical_fields, [
    { field_id: "comercial_credito", label: "Luminotécnica", value: "Equipe C" },
  ]);

  const casaMigrated = (await call("/api/admin/projects/" + casaSyncId)).data;
  assert.equal(casaMigrated.architects, "");
  assert.equal(casaMigrated.location, "");
  assert.equal(casaMigrated.year, null);
  assert.deepEqual(casaMigrated.technical_fields, [
    { field_id: "architects", label: "Arquitetura", value: "Sall Studio" },
    { field_id: "interiores", label: "Design de Interiores", value: "Anna Beatriz" },
  ]);
} finally {
  for (const id of [casaSyncId, comercial1Id, comercial2Id, comercial3Id, aptoControlId, paisagismoSyncId]) {
    await call("/api/admin/projects/" + id, { method: "DELETE" }).catch(() => {});
  }
  await patch("/api/admin/settings/ficha-tecnica", { category_technical_fields: initialTechnicalFields });
}

await call("/api/admin/logout", { method: "POST", requestOrigin: "https://example.com", status: 401 });
const logoutReply = await call("/api/admin/logout", { method: "POST" });
assert.equal(logoutReply.reply.headers.get("clear-site-data"), '"cache"');
await call("/api/admin/session", { status: 401 });
for (let index = 0; index < 3; index++) {
  await call("/api/admin/login", { method: "POST", value: { ...credentials, email: "errado@example.com" }, status: 401 });
}
await call("/api/admin/login", { method: "POST", value: credentials, status: 429 });
console.log("Prévia local validada: contas, autorização, senha, sessão, limite de tentativas, D1, R2, publicação, visualizações e privacidade.");

