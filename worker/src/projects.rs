use super::*;
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashSet;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};
use wasm_bindgen::JsValue;

const COLUMNS: &str = "id, slug, body, published, cover_id, created_at, updated_at, version";
const VIEW_COUNT: &str = "(SELECT coalesce(sum(views), 0) FROM project_views
    WHERE project_id = projects.id) AS view_count";
const COVER: &str = "(SELECT json_object('id', m.id, 'width', m.width, 'height', m.height, 'variants', json(m.variants))
    FROM media m WHERE m.id = projects.cover_id AND m.ready = 1) AS cover";
const IMAGES: &str = "(SELECT json_group_array(json_object('id', m.id, 'project_id', m.project_id,
    'kind', m.kind, 'width', m.width, 'height', m.height, 'variants', json(m.variants),
    'sort_order', g.key) ORDER BY g.key)
    FROM json_each(projects.gallery) g JOIN media m ON m.id = g.value AND m.project_id = projects.id
    WHERE m.ready = 1) AS images";

#[derive(Deserialize)]
struct Row {
    id: String,
    slug: String,
    body: String,
    published: u8,
    cover_id: Option<String>,
    created_at: String,
    updated_at: String,
    version: u32,
    #[serde(default)]
    view_count: Option<u64>,
    #[serde(default)]
    cover: Option<String>,
    #[serde(default)]
    images: Option<String>,
}

impl Row {
    fn data(self, admin: bool) -> ApiResult<Value> {
        let mut data: Value =
            serde_json::from_str(&self.body).map_err(|_| ApiError(500, "Projeto inválido."))?;
        if let Some(fields) = data.as_object_mut() {
            fields.remove("featured");
        }
        data["id"] = json!(self.id);
        data["slug"] = json!(self.slug);
        data["published"] = json!(self.published == 1);
        data["cover_id"] = json!(self.cover_id);
        data["created_at"] = json!(self.created_at);
        data["updated_at"] = json!(self.updated_at);
        data["sort_order"] = json!(0);
        if admin {
            data["version"] = json!(self.version);
            if let Some(count) = self.view_count {
                data["view_count"] = json!(count);
            }
        }
        if let Some(cover) = self.cover {
            let image: media::Image = serde_json::from_str(&cover).map_err(media::invalid_image)?;
            data["cover"] = json!(image.source(admin));
        }
        if let Some(images) = self.images {
            let images: Vec<media::GalleryImage> =
                serde_json::from_str(&images).map_err(media::invalid_image)?;
            data["images"] = json!(images
                .into_iter()
                .map(|image| image.data(admin))
                .collect::<Vec<_>>());
        }
        Ok(data)
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ProjectInput {
    pub(crate) title: String,
    pub(crate) category: String,
    pub(crate) description: String,
    pub(crate) location: String,
    pub(crate) year: Option<u16>,
    pub(crate) area: String,
    pub(crate) architects: String,
    pub(crate) photography: String,
    pub(crate) technical_fields: Vec<TechnicalField>,
    // Accept older editor payloads without saving the retired setting.
    #[serde(rename = "featured", default, skip_serializing)]
    _legacy_featured: bool,
    // Accept the editor's cover, but persist it only in projects.cover_id.
    #[serde(skip_serializing)]
    pub(crate) cover_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) slideshow_image_ids: Option<Vec<String>>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct TechnicalField {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) field_id: Option<String>,
    pub(crate) label: String,
    pub(crate) value: String,
}

pub(crate) fn valid_field_id(value: &str) -> bool {
    (1..=64).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    published: bool,
    version: u32,
    gallery: Vec<String>,
    fields: ProjectInput,
}

pub fn trim(field: &mut String, min: usize, max: usize) -> ApiResult<()> {
    *field = field.trim().to_owned();
    if !(min..=max).contains(&field.encode_utf16().count()) {
        return Err(BAD_REQUEST);
    }
    Ok(())
}

impl ProjectInput {
    fn validate(&mut self) -> ApiResult<()> {
        trim(&mut self.title, 1, 120)?;
        trim(&mut self.description, 0, 12000)?;
        trim(&mut self.location, 0, 180)?;
        trim(&mut self.area, 0, 100)?;
        trim(&mut self.architects, 0, 400)?;
        trim(&mut self.photography, 0, 400)?;
        if !matches!(
            self.category.as_str(),
            "casas" | "apartamentos" | "comerciais" | "paisagismo"
        ) || self.year.is_some_and(|year| !(1900..=2200).contains(&year))
            || self.cover_id.as_deref().is_some_and(|id| !uuid(id))
            || self.technical_fields.len() > 30
        {
            return Err(BAD_REQUEST);
        }
        for field in &mut self.technical_fields {
            if let Some(id) = field.field_id.as_mut() {
                *id = id.trim().to_owned();
                if id.is_empty() {
                    field.field_id = None;
                } else if !valid_field_id(id) {
                    return Err(BAD_REQUEST);
                }
            }
            trim(&mut field.label, 1, 80)?;
            trim(&mut field.value, 1, 500)?;
        }
        if let Some(ids) = &self.slideshow_image_ids {
            let mut seen = HashSet::new();
            if ids.len() > 400 || !ids.iter().all(|id| uuid(id) && seen.insert(id)) {
                return Err(BAD_REQUEST);
            }
        }
        Ok(())
    }
}

fn slugify(title: &str) -> String {
    let mut slug = String::new();
    let mut separator = false;
    for ch in title
        .nfd()
        .filter(|ch| !is_combining_mark(*ch))
        .flat_map(char::to_lowercase)
    {
        if ch.is_ascii_alphanumeric() {
            if separator && !slug.is_empty() {
                slug.push('-');
            }
            slug.push(ch);
            separator = false;
        } else {
            separator = true;
        }
    }
    if slug.is_empty() {
        return "projeto".into();
    }
    slug.truncate(120);
    slug
}

async fn row_by_id(db: &D1Database, id: &str) -> ApiResult<Option<Row>> {
    Ok(db
        .prepare(format!("SELECT {COLUMNS} FROM projects WHERE id = ?"))
        .bind(&[id.into()])?
        .first(None)
        .await?)
}

pub async fn by_id(db: &D1Database, id: &str) -> ApiResult {
    let row = db
        .prepare(format!(
            "SELECT {COLUMNS}, {IMAGES} FROM projects WHERE id = ?"
        ))
        .bind(&[id.into()])?
        .first::<Row>(None)
        .await?
        .ok_or(NOT_FOUND)?;
    response(row.data(true)?)
}

pub async fn by_slug(db: &D1Database, slug: &str) -> ApiResult {
    let item = db
        .prepare(format!(
            "SELECT {COLUMNS}, {IMAGES} FROM projects WHERE slug = ? AND published = 1"
        ))
        .bind(&[slug.into()])?
        .first::<Row>(None)
        .await?
        .ok_or(NOT_FOUND)?;
    response(item.data(false)?)
}

pub async fn list(db: &D1Database, category: Option<&str>, admin: bool) -> ApiResult {
    let mut query = format!("SELECT {COLUMNS}, {COVER}");
    if admin {
        query.push_str(", ");
        query.push_str(VIEW_COUNT);
    }
    query.push_str(" FROM projects");
    let mut params = vec![];
    if !admin {
        query.push_str(" WHERE published = 1");
        if let Some(category) = category {
            query.push_str(" AND json_extract(body, '$.category') = ?");
            params.push(category.into());
        }
    }
    query.push_str(" ORDER BY created_at DESC, id DESC");
    let rows = db
        .prepare(query)
        .bind(&params)?
        .all()
        .await?
        .results::<Row>()?;
    response(
        rows.into_iter()
            .map(|row| row.data(admin))
            .collect::<ApiResult<Vec<_>>>()?,
    )
}

// Store one counter per project and calendar day in Brasília (UTC-3).
pub async fn record_view(db: &D1Database, id: &str) -> ApiResult {
    let result = db
        .prepare(
            "INSERT INTO project_views (project_id, view_date)
             SELECT id, date('now', '-3 hours') FROM projects WHERE id = ? AND published = 1
             ON CONFLICT(project_id, view_date) DO UPDATE SET views = views + 1",
        )
        .bind(&[id.into()])?
        .run()
        .await?;
    if result.meta()?.and_then(|meta| meta.changes) == Some(0) {
        return Err(NOT_FOUND);
    }
    response(json!({ "ok": true }))
}

pub async fn clear_views(db: &D1Database, id: &str, req: &mut Request) -> ApiResult {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct ClearViews {
        period: String,
    }
    #[derive(Deserialize)]
    struct Count {
        view_count: u64,
    }
    let input: ClearViews = body(req).await?;
    let offset = match input.period.as_str() {
        "1w" => "-7 days",
        "1m" => "-1 month",
        "3m" => "-3 months",
        "6m" => "-6 months",
        "12m" => "-12 months",
        _ => return Err(BAD_REQUEST),
    };
    // Exclude the cutoff day so the last week includes today and six previous days.
    let results = db
        .batch(vec![
            db.prepare(
                "DELETE FROM project_views WHERE project_id = ?
                 AND view_date > date('now', '-3 hours', ?, 'floor')",
            )
            .bind(&[id.into(), offset.into()])?,
            db.prepare(format!("SELECT {VIEW_COUNT} FROM projects WHERE id = ?"))
                .bind(&[id.into()])?,
        ])
        .await?;
    let count = results[1].results::<Count>()?.pop().ok_or(NOT_FOUND)?;
    let cleared = results[0]
        .meta()?
        .and_then(|meta| meta.changes)
        .unwrap_or(0)
        > 0;
    response(json!({ "view_count": count.view_count, "cleared": cleared }))
}

pub async fn slides(db: &D1Database) -> ApiResult {
    #[derive(Deserialize)]
    struct SlideRow {
        image: String,
        title: String,
        category: String,
        slug: String,
    }

    let rows = db
        .prepare(
            "SELECT json_object('id', m.id, 'width', m.width, 'height', m.height, 'variants', json(m.variants)) AS image,
                json_extract(p.body, '$.title') AS title, json_extract(p.body, '$.category') AS category, p.slug
         FROM projects p, json_each(p.gallery) g JOIN media m ON m.id = g.value AND m.project_id = p.id
         WHERE p.published = 1 AND m.ready = 1
           AND m.id IN (
               SELECT value FROM json_each(p.body, '$.slideshow_image_ids')
           )",
        )
        .all()
        .await?
        .results::<SlideRow>()?;
    let slides = rows
        .into_iter()
        .map(|row| {
            let image: media::Image =
                serde_json::from_str(&row.image).map_err(media::invalid_image)?;
            Ok(json!({
                "id": image.id, "title": row.title, "alt": row.title, "source": image.source(false),
                "href": format!("/projetos/{}/{}", row.category, row.slug)
            }))
        })
        .collect::<ApiResult<Vec<_>>>()?;
    response(slides)
}

pub fn write_error(error: worker::Error) -> ApiError {
    let message = error.to_string();
    if message.contains("invalid_cover") {
        return ApiError(
            409,
            "Selecione uma capa do próprio projeto ou retire-o de publicação antes de removê-la.",
        );
    }
    if message.contains("pending_media_limit") {
        return ApiError(409, "Há muitos envios pendentes para este projeto.");
    }
    if message.contains("invalid_gallery") {
        return ApiError(
            409,
            "A galeria deve conter apenas envios concluídos do próprio projeto.",
        );
    }
    if message.contains("invalid_slides") {
        return ApiError(
            409,
            "Selecione as fotos do slideshow na galeria do projeto.",
        );
    }
    if message.contains("referenced_project_media") {
        return ApiError(409, "Remova a foto no editor e salve a galeria.");
    }
    if message.contains("retired_media") || message.contains("referenced_media") {
        return ApiError(409, "A imagem foi removida ou ainda está em uso.");
    }
    if message.contains("FOREIGN KEY") {
        return NOT_FOUND;
    }
    error.into()
}

pub async fn create(db: &D1Database, id: &str, req: &mut Request) -> ApiResult {
    let mut fields: ProjectInput = body(req).await?;
    fields.validate()?;
    if fields.cover_id.is_some()
        || fields
            .slideshow_image_ids
            .as_ref()
            .is_some_and(|ids| !ids.is_empty())
    {
        return Err(BAD_REQUEST);
    }
    if let Some(existing) = row_by_id(db, id).await? {
        return response(existing.data(true)?);
    }

    let now: String = js_sys::Date::new_0().to_iso_string().into();
    let data = serde_json::to_string(&fields).map_err(|_| BAD_REQUEST)?;
    let base = slugify(&fields.title);
    for attempt in 1..=100 {
        let slug = if attempt == 1 {
            base.clone()
        } else {
            format!("{base}-{attempt}")
        };
        let result = db
            .prepare(
                "INSERT INTO projects(id, slug, body, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
            )
            .bind(&[
                id.into(),
                slug.into(),
                data.as_str().into(),
                now.as_str().into(),
                now.as_str().into(),
            ])?
            .run()
            .await;

        match result {
            Ok(_) => return by_id(db, id).await,
            Err(error) if error.to_string().contains("projects.slug") => continue,
            Err(error) => return Err(write_error(error)),
        }
    }
    Err(ApiError(
        409,
        "Não foi possível reservar um endereço para o projeto.",
    ))
}

pub async fn save(db: &D1Database, id: &str, req: &mut Request) -> ApiResult {
    let mut edit: Edit = body(req).await?;
    edit.fields.validate()?;
    let gallery: HashSet<_> = edit.gallery.iter().map(String::as_str).collect();
    if edit.version == 0
        || gallery.len() != edit.gallery.len()
        || gallery.len() > 400
        || gallery.iter().any(|id| !uuid(id))
    {
        return Err(BAD_REQUEST);
    }
    if edit.published && edit.fields.cover_id.is_none()
        || edit
            .fields
            .cover_id
            .as_deref()
            .is_some_and(|id| !gallery.contains(id))
    {
        return Err(ApiError(
            409,
            "Selecione uma capa da galeria antes de publicar.",
        ));
    }

    let cover = edit
        .fields
        .cover_id
        .as_deref()
        .map_or(JsValue::NULL, JsValue::from_str);
    let now: String = js_sys::Date::new_0().to_iso_string().into();
    let body = serde_json::to_string(&edit.fields).map_err(|_| BAD_REQUEST)?;
    let gallery = serde_json::to_string(&edit.gallery).map_err(|_| BAD_REQUEST)?;
    let row = db
        .prepare(format!(
            "UPDATE projects SET body = ?, gallery = ?, cover_id = ?, published = ?,
         updated_at = ?, version = version + 1
         WHERE id = ? AND version = ? RETURNING {COLUMNS}"
        ))
        .bind(&[
            body.into(),
            gallery.into(),
            cover,
            u8::from(edit.published).into(),
            now.into(),
            id.into(),
            edit.version.into(),
        ])?
        .first::<Row>(None)
        .await
        .map_err(write_error)?;

    match row {
        Some(row) => response(row.data(true)?),
        None if row_by_id(db, id).await?.is_some() => Err(ApiError(
            412,
            "Outra edição deste projeto foi salva. Seu rascunho continua aberto. Confira a versão atual em outra aba.",
        )),
        None => Err(NOT_FOUND),
    }
}

pub async fn delete(db: &D1Database, env: &Env, id: &str) -> ApiResult {
    #[derive(Deserialize)]
    struct MediaId {
        id: String,
    }
    let gallery = db
        .prepare("SELECT id FROM media WHERE project_id = ?")
        .bind(&[id.into()])?
        .all()
        .await?
        .results::<MediaId>()?
        .into_iter()
        .map(|row| row.id)
        .collect::<Vec<_>>();
    let result = db
        .prepare("DELETE FROM projects WHERE id = ?")
        .bind(&[id.into()])?
        .run()
        .await
        .map_err(write_error)?;
    if result.meta()?.and_then(|meta| meta.changes).unwrap_or(0) == 0 {
        return Err(NOT_FOUND);
    }
    let pending = !media::delete_queued_now(db, env, &gallery).await;
    response(json!({ "cleanupPending": pending }))
}
