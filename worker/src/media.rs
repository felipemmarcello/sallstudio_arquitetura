use super::*;
use js_sys::Uint8Array;
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use wasm_bindgen::prelude::*;

const VARIANTS: [u16; 3] = [320, 640, 1280];
const MAX_BYTES: usize = 15 * 1024 * 1024;
const MAX_DIMENSION: u16 = 2200;
const VALIDATED_IMAGE: (&str, &str) = ("validated-image", "1");
const INVALID_IMAGE: ApiError = ApiError(
    422,
    "A imagem está incompleta ou tem dimensões diferentes das esperadas.",
);
const IMAGES_UNAVAILABLE: ApiError = ApiError(
    503,
    "A validação de imagens está temporariamente indisponível.",
);

#[wasm_bindgen(module = "/src/image-transform.js")]
extern "C" {
    #[wasm_bindgen(catch, js_name = imageInfo)]
    async fn image_info(env: &Env, bytes: &Uint8Array) -> Result<JsValue>;

    #[wasm_bindgen(catch, js_name = reencodeImage)]
    async fn reencode_image(
        env: &Env,
        bytes: &Uint8Array,
        format: &str,
    ) -> Result<web_sys::Response>;
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Stage {
    kind: String,
    project_id: Option<String>,
    width: u16,
    height: u16,
}

#[derive(Deserialize)]
struct Media {
    id: String,
    storage_prefix: String,
    kind: String,
    project_id: Option<String>,
    width: u16,
    height: u16,
    variants: String,
    ready: u8,
    #[serde(default)]
    sort_order: u16,
}

#[derive(Deserialize)]
pub struct Image {
    pub id: String,
    width: u16,
    height: u16,
    variants: Vec<u16>,
}

impl Image {
    pub fn source(&self, admin: bool) -> Value {
        let scope = if admin {
            "/api/admin/media"
        } else {
            "/api/media"
        };
        let path = format!("{scope}/{}", self.id);
        let original = format!("{path}/original");
        let mut candidates: Vec<_> = self
            .variants
            .iter()
            .map(|width| format!("{path}/{width} {width}w"))
            .collect();
        if !candidates.is_empty() {
            candidates.push(format!("{original} {}w", self.width));
        }
        json!({ "src": original, "srcSet": candidates.join(", "), "width": self.width, "height": self.height })
    }
}

#[derive(Deserialize)]
pub struct GalleryImage {
    #[serde(flatten)]
    image: Image,
    project_id: String,
    kind: String,
    sort_order: u16,
}

impl GalleryImage {
    pub fn data(self, admin: bool) -> Value {
        json!({
            "id": self.image.id, "project_id": self.project_id, "kind": self.kind,
            "width": self.image.width, "height": self.image.height, "sort_order": self.sort_order,
            "source": self.image.source(admin)
        })
    }
}

pub fn invalid_image(_: serde_json::Error) -> ApiError {
    ApiError(500, "Imagem inválida.")
}

impl Media {
    fn variants(&self) -> ApiResult<Vec<u16>> {
        serde_json::from_str(&self.variants).map_err(invalid_image)
    }
    fn source(&self, admin: bool) -> ApiResult<Value> {
        Ok(Image {
            id: self.id.clone(),
            width: self.width,
            height: self.height,
            variants: self.variants()?,
        }
        .source(admin))
    }
    fn data(&self, admin: bool) -> ApiResult<Value> {
        Ok(
            json!({ "id": self.id, "kind": self.kind, "project_id": self.project_id,
            "width": self.width, "height": self.height, "sort_order": self.sort_order,
            "source": self.source(admin)? }),
        )
    }
    fn parts(&self) -> ApiResult<Vec<String>> {
        let mut parts = vec!["original".to_string()];
        parts.extend(self.variants()?.into_iter().map(|v| v.to_string()));
        Ok(parts)
    }

    fn dimensions(&self, part: &str) -> ApiResult<(u16, u16)> {
        if part == "original" {
            return Ok((self.width, self.height));
        }
        let width: u16 = part.parse().map_err(|_| NOT_FOUND)?;
        let height = (u32::from(self.height) * u32::from(width) + u32::from(self.width) / 2)
            / u32::from(self.width);
        Ok((width, height.max(1) as u16))
    }
}

fn key(prefix: &str, id: &str, part: &str) -> String {
    format!("{prefix}/{id}/{part}")
}

async fn find(db: &D1Database, id: &str, admin: bool) -> ApiResult<Media> {
    let query = if admin {
        "SELECT * FROM media WHERE id = ?"
    } else {
        "SELECT * FROM visible_media WHERE id = ?"
    };
    db.prepare(query)
        .bind(&[id.into()])?
        .first(None)
        .await?
        .ok_or(NOT_FOUND)
}

pub async fn gallery(db: &D1Database, id: &str, admin: bool) -> ApiResult {
    let rows = db
        .prepare(
            "SELECT m.*, CAST(g.key AS INTEGER) AS sort_order
        FROM projects p, json_each(p.gallery) g JOIN media m ON m.id = g.value
        WHERE p.id = ? AND (p.published = 1 OR ? = 1) AND m.ready = 1 ORDER BY sort_order",
        )
        .bind(&[id.into(), u8::from(admin).into()])?
        .all()
        .await?
        .results::<Media>()?;
    response(
        rows.iter()
            .map(|image| image.data(admin))
            .collect::<ApiResult<Vec<_>>>()?,
    )
}

pub async fn stage(db: &D1Database, id: &str, req: &mut Request) -> ApiResult {
    let input: Stage = body(req).await?;
    if !matches!(
        input.kind.as_str(),
        "project"
            | "favicon"
            | "project_card_logo"
            | "footer_logo"
            | "portrait_guilherme"
            | "portrait_anna"
    ) || (input.kind == "project") != input.project_id.is_some()
        || input.project_id.as_deref().is_some_and(|id| !uuid(id))
        || !(1..=MAX_DIMENSION).contains(&input.width)
        || !(1..=MAX_DIMENSION).contains(&input.height)
    {
        return Err(BAD_REQUEST);
    }
    let variants: Vec<_> = VARIANTS
        .into_iter()
        .filter(|width| *width < input.width)
        .collect();
    let variants = serde_json::to_string(&variants).map_err(|_| BAD_REQUEST)?;
    let project = input
        .project_id
        .as_deref()
        .map(JsValue::from_str)
        .unwrap_or(JsValue::NULL);
    let prefix = match input.kind.as_str() {
        "favicon" => "icone".to_string(),
        "project_card_logo" => "logo".to_string(),
        "footer_logo" => "rodape".to_string(),
        "portrait_guilherme" | "portrait_anna" => "arquitetos".to_string(),
        "project" => {
            let project_id = input.project_id.as_deref().ok_or(BAD_REQUEST)?;
            let category = db.prepare("SELECT json_extract(body, '$.category') AS category FROM projects WHERE id = ?")
                .bind(&[project_id.into()])?.first::<String>(Some("category")).await?.ok_or(NOT_FOUND)?;
            let folder = match category.as_str() {
                "casas" => "casa",
                "apartamentos" => "apartamento",
                "comerciais" => "comercial",
                "paisagismo" => "paisagismo",
                _ => return Err(BAD_REQUEST),
            };
            format!("projetos/{folder}/{project_id}")
        }
        _ => return Err(BAD_REQUEST),
    };
    db.prepare(
        "INSERT INTO media(id, project_id, kind, width, height, variants, storage_prefix) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING",
    )
    .bind(&[
        id.into(),
        project,
        input.kind.as_str().into(),
        input.width.into(),
        input.height.into(),
        variants.into(),
        prefix.into(),
    ])?
    .run()
    .await
    .map_err(projects::write_error)?;
    let saved = find(db, id, true).await?;
    if saved.kind != input.kind
        || saved.project_id != input.project_id
        || saved.width != input.width
        || saved.height != input.height
    {
        return Err(ApiError(
            409,
            "Esta imagem já está vinculada a outro conteúdo.",
        ));
    }
    response(json!({ "ready": saved.ready == 1 }))
}

fn content_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes.starts_with(&[255, 216, 255]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        return Some("image/png");
    }
    if bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    None
}

async fn image_bytes(mut stream: ByteStream) -> ApiResult<Vec<u8>> {
    use futures_util::StreamExt;
    let mut data = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if data.len() + chunk.len() > MAX_BYTES {
            return Err(ApiError(413, "Use imagens de até 15 MB."));
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}

async fn check_dimensions(env: &Env, bytes: &Uint8Array, expected: (u16, u16)) -> ApiResult<()> {
    let info = image_info(env, bytes).await.map_err(|_| INVALID_IMAGE)?;
    let dimension = |name: &str| {
        js_sys::Reflect::get(&info, &name.into())
            .ok()
            .and_then(|v| v.as_f64())
    };
    if dimension("width") != Some(f64::from(expected.0))
        || dimension("height") != Some(f64::from(expected.1))
    {
        return Err(INVALID_IMAGE);
    }
    Ok(())
}

fn validated(object: &Object) -> ApiResult<bool> {
    let (key, version) = VALIDATED_IMAGE;
    Ok(object
        .custom_metadata()?
        .get(key)
        .is_some_and(|value| value == version))
}

pub async fn upload(
    db: &D1Database,
    env: &Env,
    id: &str,
    part: &str,
    req: &mut Request,
) -> ApiResult {
    let media = find(db, id, true).await?;
    if !media.parts()?.iter().any(|p| p == part) {
        return Err(NOT_FOUND);
    }
    if media.ready == 1 {
        return response(json!({}));
    }

    let bucket = env.bucket("MEDIA")?;
    let path = key(&media.storage_prefix, id, part);
    let only_if = match bucket.head(&path).await? {
        Some(object) if validated(&object)? => return response(json!({})),
        Some(object) => Conditional {
            etag_matches: Some(object.etag()),
            ..Default::default()
        },
        None => Conditional {
            etag_does_not_match: Some("*".into()),
            ..Default::default()
        },
    };

    let data = image_bytes(req.stream().map_err(|_| BAD_REQUEST)?).await?;
    let source_format = content_type(&data)
        .filter(|mime| part == "original" || *mime == "image/webp")
        .ok_or(ApiError(415, "Use imagens JPEG, PNG ou WebP."))?;
    let format = if part == "original"
        && (media.kind == "favicon"
            || (matches!(media.kind.as_str(), "project_card_logo" | "footer_logo")
                && source_format == "image/png"))
    {
        "image/png"
    } else {
        "image/webp"
    };
    let expected = media.dimensions(part)?;
    let input = Uint8Array::from(data.as_slice());
    drop(data);
    check_dimensions(env, &input, expected).await?;
    let mut output = Response::from(
        reencode_image(env, &input, format)
            .await
            .map_err(|_| IMAGES_UNAVAILABLE)?,
    );
    if output.status_code() == 422 {
        return Err(INVALID_IMAGE);
    }
    if output.status_code() != 200 {
        return Err(IMAGES_UNAVAILABLE);
    }
    let data = image_bytes(output.stream().map_err(|_| IMAGES_UNAVAILABLE)?).await?;
    if content_type(&data) != Some(format) {
        return Err(IMAGES_UNAVAILABLE);
    }
    check_dimensions(env, &Uint8Array::from(data.as_slice()), expected).await?;

    let current = find(db, id, true).await?;
    if current.ready == 1 {
        return response(json!({}));
    }
    let (validation_key, version) = VALIDATED_IMAGE;
    bucket
        .put(&path, data)
        .http_metadata(HttpMetadata {
            content_type: Some(format.into()),
            ..Default::default()
        })
        .custom_metadata(HashMap::from([(validation_key.into(), version.into())]))
        .only_if(only_if)
        .execute()
        .await?;
    if matches!(find(db, id, true).await, Err(ApiError(404, _))) {
        bucket.delete(&path).await?;
        return Err(NOT_FOUND);
    }
    response(json!({}))
}

pub async fn complete(db: &D1Database, env: &Env, id: &str) -> ApiResult {
    let media = find(db, id, true).await?;
    if media.ready == 1 {
        return response(media.data(true)?);
    }
    let bucket = env.bucket("MEDIA")?;
    for part in media.parts()? {
        let object = bucket.head(key(&media.storage_prefix, id, &part)).await?;
        if !object.as_ref().map(validated).transpose()?.unwrap_or(false) {
            return Err(ApiError(
                409,
                "O envio desta imagem ainda não foi concluído.",
            ));
        }
    }
    db.prepare("UPDATE media SET ready = 1 WHERE id = ? AND ready = 0")
        .bind(&[id.into()])?
        .run()
        .await?;
    response(find(db, id, true).await?.data(true)?)
}

pub async fn info(db: &D1Database, id: &str, admin: bool) -> ApiResult {
    let media = find(db, id, admin).await?;
    if media.ready != 1 {
        return Err(NOT_FOUND);
    }
    response(media.source(admin)?)
}

pub async fn file(
    req: &Request,
    db: &D1Database,
    env: &Env,
    id: &str,
    part: &str,
    admin: bool,
) -> ApiResult {
    let media = find(db, id, admin).await?;
    if media.ready != 1 || !media.parts()?.iter().any(|p| p == part) {
        return Err(NOT_FOUND);
    }
    let bucket = env.bucket("MEDIA")?;
    let path = key(&media.storage_prefix, id, part);
    let object = if req.method() == Method::Head {
        bucket.head(&path).await?
    } else {
        bucket.get(&path).execute().await?
    }
    .ok_or(NOT_FOUND)?;
    let content = object
        .http_metadata()
        .content_type
        .unwrap_or_else(|| "application/octet-stream".into());
    let etag = object.http_etag();
    let unchanged = !admin
        && req.headers().get("If-None-Match")?.is_some_and(|value| {
            value
                .split(',')
                .map(str::trim)
                .any(|candidate| candidate == "*" || candidate.trim_start_matches("W/") == etag)
        });
    let mut reply = if unchanged {
        Response::empty()?.with_status(304)
    } else if req.method() == Method::Head {
        Response::empty()?
    } else {
        Response::from_stream(object.body().ok_or(NOT_FOUND)?.stream()?)?
    };
    reply.headers_mut().set("Content-Type", &content)?;
    reply
        .headers_mut()
        .set("X-Content-Type-Options", "nosniff")?;
    if admin {
        reply.headers_mut().set("Cache-Control", "no-store")?;
    } else {
        reply
            .headers_mut()
            .set("Cache-Control", "private, no-cache")?;
        reply.headers_mut().set("ETag", &etag)?;
    }
    Ok(reply)
}

pub async fn delete(db: &D1Database, env: &Env, id: &str) -> ApiResult {
    db.prepare("DELETE FROM media WHERE id = ?")
        .bind(&[id.into()])?
        .run()
        .await
        .map_err(projects::write_error)?;
    let pending = !delete_queued_now(db, env, &[id.to_string()]).await;
    response(json!({ "cleanupPending": pending }))
}

// Keep the queue entry for the delayed pass, which also catches uploads already in flight.
pub async fn delete_queued_now(db: &D1Database, env: &Env, ids: &[String]) -> bool {
    async fn perform(db: &D1Database, env: &Env, ids: &[String]) -> ApiResult<()> {
        if ids.is_empty() {
            return Ok(());
        }
        #[derive(Deserialize)]
        struct Queued {
            id: String,
            storage_prefix: String,
        }
        let bucket = env.bucket("MEDIA")?;
        let mut paths = Vec::new();
        let encoded = serde_json::to_string(ids).map_err(|_| BAD_REQUEST)?;
        let rows = db.prepare("SELECT id, storage_prefix FROM media_cleanup WHERE cleaned_at IS NULL AND id IN (SELECT value FROM json_each(?))")
            .bind(&[encoded.into()])?.all().await?.results::<Queued>()?;
        for row in rows {
            paths.push(key(&row.storage_prefix, &row.id, "original"));
            paths.extend(
                VARIANTS.map(|width| key(&row.storage_prefix, &row.id, &width.to_string())),
            );
        }
        for batch in paths.chunks(1000) {
            bucket.delete_multiple(batch.to_vec()).await?;
        }
        Ok(())
    }
    match perform(db, env, ids).await {
        Ok(()) => true,
        Err(error) => {
            console_error!("R2: limpeza imediata pendente: {}", error.1);
            false
        }
    }
}

pub async fn cleanup(env: &Env) -> ApiResult<()> {
    let db = env.d1("DB")?;
    let bucket = env.bucket("MEDIA")?;
    db.prepare(
        "DELETE FROM media WHERE id IN (SELECT m.id FROM media m
        WHERE created_at < unixepoch() - 86400 AND (
          (m.project_id IS NULL AND m.id NOT IN (SELECT id FROM visible_media))
          OR (m.project_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM projects p, json_each(p.gallery) g WHERE p.id = m.project_id AND g.value = m.id
          ))
        ) LIMIT 20)",
    )
    .run()
    .await
    .map_err(projects::write_error)?;
    #[derive(Deserialize)]
    struct Pending {
        id: String,
        storage_prefix: String,
    }
    let pending = db
        .prepare(
            "SELECT id, storage_prefix FROM media_cleanup WHERE cleaned_at IS NULL
        AND queued_at <= unixepoch() - 1800 ORDER BY queued_at LIMIT 12",
        )
        .all()
        .await?
        .results::<Pending>()?;
    for item in pending {
        let mut paths = vec![key(&item.storage_prefix, &item.id, "original")];
        paths.extend(VARIANTS.map(|width| key(&item.storage_prefix, &item.id, &width.to_string())));
        match bucket.delete_multiple(paths).await {
            Ok(()) => {
                db.prepare("UPDATE media_cleanup SET cleaned_at = unixepoch() WHERE id = ?")
                    .bind(&[item.id.into()])?
                    .run()
                    .await?;
            }
            Err(error) => console_error!("R2: limpeza pendente: {}", error),
        }
    }
    Ok(())
}
