use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

fn default_true() -> bool {
    true
}

fn default_footer_logo_size() -> u16 {
    100
}

fn default_center() -> u8 {
    50
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Identity {
    favicon_id: Option<String>,
    project_card_logo_id: Option<String>,
    project_card_logo_size: u16,
    project_card_logo_position_x: u8,
    project_card_logo_position_y: u8,
    #[serde(default)]
    footer_logo_id: Option<String>,
    #[serde(default = "default_true")]
    footer_logo_visible: bool,
    #[serde(default = "default_footer_logo_size")]
    footer_logo_size: u16,
    #[serde(default = "default_center")]
    footer_logo_position_x: u8,
    #[serde(default = "default_center")]
    footer_logo_position_y: u8,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Architects {
    guilherme_portrait_id: Option<String>,
    anna_portrait_id: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Contacts {
    whatsapp: String,
    instagram: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    facebook: String,
    #[serde(default)]
    facebook_name: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectDisplay {
    show_project_descriptions: bool,
}

const MAX_TECHNICAL_FIELDS_PER_CATEGORY: usize = 30;
const MAX_CHOICE_OPTIONS: usize = 20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct CategoryTechnicalField {
    id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    builtin: Option<String>,
    kind: String,
    label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    options: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    alternate_label: Option<String>,
}

impl CategoryTechnicalField {
    fn choice_options(&self) -> Vec<String> {
        if self.kind != "choice" {
            return vec![self.label.clone()];
        }
        if let Some(options) = &self.options {
            if !options.is_empty() {
                return options.clone();
            }
        }
        if let Some(alt) = &self.alternate_label {
            return vec![self.label.clone(), alt.clone()];
        }
        vec![self.label.clone()]
    }

    fn normalize_canonical(&mut self) {
        if self.kind == "choice" {
            let options = self.choice_options();
            if let Some(first) = options.first() {
                self.label = first.clone();
            }
            self.options = Some(options);
            self.alternate_label = None;
        } else {
            self.options = None;
            self.alternate_label = None;
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct CategoryTechnicalFieldsMap {
    casas: Vec<CategoryTechnicalField>,
    apartamentos: Vec<CategoryTechnicalField>,
    comerciais: Vec<CategoryTechnicalField>,
    paisagismo: Vec<CategoryTechnicalField>,
}

impl CategoryTechnicalFieldsMap {
    fn normalize_canonical(&mut self) {
        for list in [
            &mut self.casas,
            &mut self.apartamentos,
            &mut self.comerciais,
            &mut self.paisagismo,
        ] {
            for field in list.iter_mut() {
                field.normalize_canonical();
            }
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct CategoryTechnicalFieldsPayload {
    category_technical_fields: CategoryTechnicalFieldsMap,
}

#[derive(Deserialize)]
struct SettingsRow {
    body: String,
}

#[derive(Deserialize)]
struct ProjectBodyRow {
    id: String,
    body: String,
}

fn normalize_label(value: &str) -> String {
    value.trim().to_lowercase()
}

fn fixed_field(id: &str, builtin: Option<&str>, label: &str) -> CategoryTechnicalField {
    CategoryTechnicalField {
        id: id.into(),
        builtin: builtin.map(str::to_owned),
        kind: "fixed".into(),
        label: label.into(),
        options: None,
        alternate_label: None,
    }
}

fn choice_field(id: &str, options: &[&str]) -> CategoryTechnicalField {
    let owned: Vec<String> = options.iter().map(|value| (*value).to_owned()).collect();
    CategoryTechnicalField {
        id: id.into(),
        builtin: None,
        kind: "choice".into(),
        label: owned.first().cloned().unwrap_or_default(),
        options: Some(owned),
        alternate_label: None,
    }
}

fn default_category_technical_fields() -> CategoryTechnicalFieldsMap {
    CategoryTechnicalFieldsMap {
        casas: vec![
            fixed_field("architects", Some("architects"), "Arquitetura"),
            fixed_field("interiores", None, "Interiores"),
            fixed_field("paisagismo", None, "Paisagismo"),
            fixed_field("location", Some("location"), "Localização"),
            fixed_field("year", Some("year"), "Ano"),
        ],
        apartamentos: vec![
            fixed_field("architects", Some("architects"), "Arquitetura"),
            fixed_field("interiores", None, "Interiores"),
            fixed_field("location", Some("location"), "Localização"),
            fixed_field("year", Some("year"), "Ano"),
        ],
        comerciais: vec![
            fixed_field("architects", Some("architects"), "Arquitetura"),
            choice_field("comercial_credito", &["Interiores", "Paisagismo"]),
            fixed_field("location", Some("location"), "Localização"),
            fixed_field("year", Some("year"), "Ano"),
        ],
        paisagismo: vec![
            fixed_field("architects", Some("architects"), "Arquitetura"),
            fixed_field("interiores", None, "Interiores"),
            fixed_field("location", Some("location"), "Localização"),
            fixed_field("year", Some("year"), "Ano"),
        ],
    }
}

fn validate_category_fields(fields: &mut Vec<CategoryTechnicalField>) -> ApiResult<()> {
    if fields.len() > MAX_TECHNICAL_FIELDS_PER_CATEGORY {
        return Err(ApiError(400, "Cada categoria pode ter no máximo 30 campos."));
    }
    let mut seen_ids = HashSet::new();
    let mut seen_builtins = HashSet::new();
    let mut seen_labels = HashSet::new();

    for field in fields.iter_mut() {
        field.id = field.id.trim().to_owned();
        if !projects::valid_field_id(&field.id) || !seen_ids.insert(field.id.clone()) {
            return Err(BAD_REQUEST);
        }
        if !matches!(field.kind.as_str(), "fixed" | "choice") {
            return Err(BAD_REQUEST);
        }
        if let Some(builtin) = field.builtin.as_deref() {
            if !matches!(builtin, "architects" | "location" | "year")
                || !seen_builtins.insert(builtin.to_owned())
            {
                return Err(BAD_REQUEST);
            }
            if field.kind != "fixed" {
                return Err(ApiError(
                    400,
                    "Campos fixos do sistema devem ser simples ou convertidos sem vínculo fixo.",
                ));
            }
        }
        if field.kind == "choice" {
            let raw_options = match (field.options.take(), field.alternate_label.take()) {
                (Some(options), _) => options,
                (None, Some(alt)) => vec![field.label.clone(), alt],
                (None, None) => {
                    return Err(ApiError(
                        400,
                        "Informe pelo menos 2 opções para campos de seleção.",
                    ));
                }
            };
            if raw_options.len() < 2 {
                return Err(ApiError(
                    400,
                    "Informe pelo menos 2 opções para campos de seleção.",
                ));
            }
            if raw_options.len() > MAX_CHOICE_OPTIONS {
                return Err(ApiError(
                    400,
                    "Cada campo de seleção pode ter no máximo 20 opções.",
                ));
            }
            let mut cleaned = Vec::with_capacity(raw_options.len());
            let mut local_seen = HashSet::new();
            for mut option in raw_options {
                projects::trim(&mut option, 1, 80).map_err(|_| {
                    ApiError(400, "Preencha todas as opções do campo de seleção (1 a 80 caracteres).")
                })?;
                let option_norm = normalize_label(&option);
                if !local_seen.insert(option_norm.clone()) {
                    return Err(ApiError(
                        400,
                        "As opções de seleção devem ter nomes diferentes.",
                    ));
                }
                if !seen_labels.insert(option_norm) {
                    return Err(ApiError(
                        400,
                        "Não repita nomes de campos na mesma categoria.",
                    ));
                }
                cleaned.push(option);
            }
            field.label = cleaned[0].clone();
            field.options = Some(cleaned);
            field.alternate_label = None;
        } else {
            projects::trim(&mut field.label, 1, 80).map_err(|_| {
                ApiError(400, "Informe um nome de 1 a 80 caracteres para cada campo.")
            })?;
            let primary_norm = normalize_label(&field.label);
            if !seen_labels.insert(primary_norm) {
                return Err(ApiError(
                    400,
                    "Não repita nomes de campos na mesma categoria.",
                ));
            }
            field.options = None;
            field.alternate_label = None;
        }
    }
    Ok(())
}

struct ExtractedFieldValue {
    label: String,
    value: String,
    old_option_index: Option<usize>,
    old_options_norm: Vec<String>,
}

fn sync_project_body(
    project: &mut projects::ProjectInput,
    category: &str,
    old_fields: &[CategoryTechnicalField],
    new_fields: &[CategoryTechnicalField],
) {
    let mut extracted: HashMap<String, ExtractedFieldValue> = HashMap::new();
    let mut consumed = vec![false; project.technical_fields.len()];

    for old in old_fields {
        if old.builtin.as_deref() == Some("architects") && !project.architects.trim().is_empty() {
            extracted.insert(
                old.id.clone(),
                ExtractedFieldValue {
                    label: old.label.clone(),
                    value: project.architects.clone(),
                    old_option_index: None,
                    old_options_norm: vec![normalize_label(&old.label)],
                },
            );
        }
    }

    // 1. Exact match by field_id.
    for old in old_fields.iter().filter(|field| field.builtin.is_none()) {
        if let Some((index, entry)) = project
            .technical_fields
            .iter()
            .enumerate()
            .find(|(idx, entry)| {
                !consumed[*idx] && entry.field_id.as_deref() == Some(old.id.as_str())
            })
        {
            consumed[index] = true;
            let old_options_norm: Vec<String> = old
                .choice_options()
                .iter()
                .map(|option| normalize_label(option))
                .collect();
            let entry_norm = normalize_label(&entry.label);
            let old_option_index = if old.kind == "choice" {
                old_options_norm
                    .iter()
                    .position(|option| *option == entry_norm)
            } else {
                None
            };
            extracted.insert(
                old.id.clone(),
                ExtractedFieldValue {
                    label: entry.label.clone(),
                    value: entry.value.clone(),
                    old_option_index,
                    old_options_norm,
                },
            );
        }
    }

    // 2. Fallback match by legacy label (including legacy paisagismo credit stored as "Paisagismo").
    for old in old_fields {
        if old.builtin.is_some() || extracted.contains_key(&old.id) {
            continue;
        }
        let old_options_norm: Vec<String> = old
            .choice_options()
            .iter()
            .map(|option| normalize_label(option))
            .collect();
        if let Some((index, entry, old_option_index)) = project
            .technical_fields
            .iter()
            .enumerate()
            .find_map(|(idx, entry)| {
                if consumed[idx] {
                    return None;
                }
                let entry_norm = normalize_label(&entry.label);
                if let Some(opt_idx) = old_options_norm
                    .iter()
                    .position(|option| *option == entry_norm)
                {
                    return Some((
                        idx,
                        entry,
                        if old.kind == "choice" {
                            Some(opt_idx)
                        } else {
                            None
                        },
                    ));
                }
                if category == "paisagismo"
                    && old.id == "interiores"
                    && entry_norm == "paisagismo"
                {
                    return Some((idx, entry, None));
                }
                None
            })
        {
            consumed[index] = true;
            extracted.insert(
                old.id.clone(),
                ExtractedFieldValue {
                    label: entry.label.clone(),
                    value: entry.value.clone(),
                    old_option_index,
                    old_options_norm,
                },
            );
        }
    }

    // Preserve unmatched extra entries (e.g. arbitrary API-supplied fields).
    let mut extras: Vec<projects::TechnicalField> = project
        .technical_fields
        .iter()
        .enumerate()
        .filter_map(|(idx, entry)| {
            (!consumed[idx]).then(|| projects::TechnicalField {
                field_id: entry.field_id.clone(),
                label: entry.label.clone(),
                value: entry.value.clone(),
            })
        })
        .collect();

    let has_architects_builtin = new_fields
        .iter()
        .any(|field| field.builtin.as_deref() == Some("architects"));
    let has_location_builtin = new_fields
        .iter()
        .any(|field| field.builtin.as_deref() == Some("location"));
    let has_year_builtin = new_fields
        .iter()
        .any(|field| field.builtin.as_deref() == Some("year"));

    if !has_architects_builtin {
        project.architects.clear();
    } else if project.architects.trim().is_empty() {
        if let Some(architects_field) = new_fields
            .iter()
            .find(|field| field.builtin.as_deref() == Some("architects"))
        {
            if let Some(found) = extracted.remove(&architects_field.id) {
                let mut value = String::new();
                let mut units = 0;
                for ch in found.value.chars() {
                    let len = ch.len_utf16();
                    if units + len > 400 {
                        break;
                    }
                    value.push(ch);
                    units += len;
                }
                project.architects = value;
            }
        }
    }
    if !has_location_builtin {
        project.location.clear();
    }
    if !has_year_builtin {
        project.year = None;
    }

    let mut rebuilt = Vec::new();
    for new_def in new_fields.iter().filter(|field| field.builtin.is_none()) {
        let new_options = new_def.choice_options();
        let new_options_norm: Vec<String> = new_options
            .iter()
            .map(|option| normalize_label(option))
            .collect();
        let matched = extracted.remove(&new_def.id).or_else(|| {
            let pos = extras.iter().position(|entry| {
                let entry_norm = normalize_label(&entry.label);
                new_options_norm.iter().any(|option| *option == entry_norm)
            })?;
            let entry = extras.remove(pos);
            let entry_norm = normalize_label(&entry.label);
            let matched_index = if new_def.kind == "choice" {
                new_options_norm
                    .iter()
                    .position(|option| *option == entry_norm)
            } else {
                None
            };
            Some(ExtractedFieldValue {
                label: entry.label,
                value: entry.value,
                old_option_index: matched_index,
                old_options_norm: new_options_norm.clone(),
            })
        });

        if let Some(found) = matched {
            if !found.value.trim().is_empty() {
                let label = if new_def.kind == "choice" {
                    let prev_norm = normalize_label(&found.label);
                    if let Some(exact) = new_options
                        .iter()
                        .find(|option| normalize_label(option) == prev_norm)
                    {
                        exact.clone()
                    } else if let Some(opt_idx) = found.old_option_index {
                        if let Some(positional) = new_options.get(opt_idx) {
                            let pos_norm = normalize_label(positional);
                            if !found
                                .old_options_norm
                                .iter()
                                .any(|old_option| *old_option == pos_norm)
                            {
                                positional.clone()
                            } else {
                                new_def.label.clone()
                            }
                        } else {
                            new_def.label.clone()
                        }
                    } else {
                        new_def.label.clone()
                    }
                } else {
                    new_def.label.clone()
                };
                rebuilt.push(projects::TechnicalField {
                    field_id: Some(new_def.id.clone()),
                    label,
                    value: found.value,
                });
            }
        }
    }
    rebuilt.extend(extras);
    rebuilt.truncate(MAX_TECHNICAL_FIELDS_PER_CATEGORY);
    project.technical_fields = rebuilt;
}

async fn save_technical_fields(db: &D1Database, req: &mut Request) -> ApiResult {
    let mut input: CategoryTechnicalFieldsPayload = body(req).await?;
    validate_category_fields(&mut input.category_technical_fields.casas)?;
    validate_category_fields(&mut input.category_technical_fields.apartamentos)?;
    validate_category_fields(&mut input.category_technical_fields.comerciais)?;
    validate_category_fields(&mut input.category_technical_fields.paisagismo)?;

    let previous_raw = db
        .prepare("SELECT body FROM category_technical_fields WHERE id = 1")
        .first::<String>(Some("body"))
        .await?;
    let mut previous = previous_raw
        .as_deref()
        .and_then(|value| serde_json::from_str::<CategoryTechnicalFieldsPayload>(value).ok())
        .map(|payload| payload.category_technical_fields)
        .unwrap_or_else(default_category_technical_fields);
    previous.normalize_canonical();

    let data = serde_json::to_string(&input).map_err(|_| BAD_REQUEST)?;
    let now: String = js_sys::Date::new_0().to_iso_string().into();

    let mut statements = vec![db
        .prepare(
            "INSERT INTO category_technical_fields (id, body) VALUES (1, ?)
             ON CONFLICT(id) DO UPDATE SET body = excluded.body WHERE body <> excluded.body",
        )
        .bind(&[data.into()])?];

    let pairs = [
        ("casas", &previous.casas, &input.category_technical_fields.casas),
        (
            "apartamentos",
            &previous.apartamentos,
            &input.category_technical_fields.apartamentos,
        ),
        (
            "comerciais",
            &previous.comerciais,
            &input.category_technical_fields.comerciais,
        ),
        (
            "paisagismo",
            &previous.paisagismo,
            &input.category_technical_fields.paisagismo,
        ),
    ];

    let mut affected_projects: usize = 0;
    let mut updated_projects: usize = 0;

    for (category, old_fields, new_fields) in pairs {
        if old_fields == new_fields {
            continue;
        }
        let rows = db
            .prepare("SELECT id, body FROM projects WHERE json_extract(body, '$.category') = ?")
            .bind(&[category.into()])?
            .all()
            .await?
            .results::<ProjectBodyRow>()?;
        affected_projects += rows.len();
        for row in rows {
            let mut project: projects::ProjectInput = serde_json::from_str(&row.body)
                .map_err(|_| ApiError(500, "Projeto inválido."))?;
            sync_project_body(&mut project, category, old_fields, new_fields);
            let next_body = serde_json::to_string(&project).map_err(|_| BAD_REQUEST)?;
            if next_body != row.body {
                updated_projects += 1;
                statements.push(
                    db.prepare(
                        "UPDATE projects SET body = ?, updated_at = ?, version = version + 1 WHERE id = ?",
                    )
                    .bind(&[next_body.into(), now.as_str().into(), row.id.into()])?,
                );
            }
        }
    }

    db.batch(statements).await.map_err(projects::write_error)?;
    response(json!({
        "settings": input,
        "affectedProjects": affected_projects,
        "updatedProjects": updated_projects,
        "cleanupPending": false
    }))
}

pub async fn read(db: &D1Database) -> ApiResult {
    let rows = db
        .prepare(
            "SELECT body FROM settings
             UNION ALL SELECT body FROM project_display
             UNION ALL SELECT body FROM category_technical_fields",
        )
        .all()
        .await?
        .results::<SettingsRow>()?;
    let mut settings = Map::new();
    for row in rows {
        let data: Map<String, Value> =
            serde_json::from_str(&row.body).map_err(|_| ApiError(500, "Configuração inválida."))?;
        settings.extend(data);
    }
    if let Some(raw_fields) = settings.get("category_technical_fields").cloned() {
        if let Ok(mut parsed) = serde_json::from_value::<CategoryTechnicalFieldsMap>(raw_fields) {
            parsed.normalize_canonical();
            if let Ok(normalized) = serde_json::to_value(parsed) {
                settings.insert("category_technical_fields".into(), normalized);
            }
        }
    }
    response(settings)
}

pub async fn save(db: &D1Database, env: &Env, tab: &str, req: &mut Request) -> ApiResult {
    let (data, refs) = match tab {
        "projetos" => {
            let input: ProjectDisplay = body(req).await?;
            let data = serde_json::to_string(&input).map_err(|_| BAD_REQUEST)?;
            db.prepare("UPDATE project_display SET body = ? WHERE id = 1")
                .bind(&[data.into()])?
                .run()
                .await?;
            return response(json!({ "settings": input, "cleanupPending": false }));
        }
        "ficha-tecnica" => return save_technical_fields(db, req).await,
        "identidade" => {
            let mut input: Identity = body(req).await?;
            if !(40..=200).contains(&input.project_card_logo_size)
                || input.project_card_logo_position_x > 100
                || input.project_card_logo_position_y > 100
                || !(10..=200).contains(&input.footer_logo_size)
                || input.footer_logo_position_x > 100
                || input.footer_logo_position_y > 100
            {
                return Err(BAD_REQUEST);
            }
            if input.footer_logo_id.is_some() {
                input.footer_logo_visible = true;
            }
            let refs = vec![
                input.favicon_id.clone(),
                input.project_card_logo_id.clone(),
                input.footer_logo_id.clone(),
            ];
            (serde_json::to_string(&input), refs)
        }
        "arquitetos" => {
            let input: Architects = body(req).await?;
            let refs = vec![
                input.guilherme_portrait_id.clone(),
                input.anna_portrait_id.clone(),
            ];
            (serde_json::to_string(&input), refs)
        }
        "contatos" => {
            let mut input: Contacts = body(req).await?;
            projects::trim(&mut input.email, 0, 254)?;
            if !input.email.is_empty() && auth::normalized_email(&input.email).is_none() {
                return Err(BAD_REQUEST);
            }
            projects::trim(&mut input.facebook, 0, 500)?;
            projects::trim(&mut input.facebook_name, 0, 150)?;
            if !input.facebook.is_empty() {
                let url = Url::parse(&input.facebook).map_err(|_| BAD_REQUEST)?;
                if url.scheme() != "https"
                    || !matches!(url.host_str(), Some("facebook.com" | "www.facebook.com" | "m.facebook.com"))
                    || !url.username().is_empty() || url.password().is_some() || url.port().is_some()
                {
                    return Err(BAD_REQUEST);
                }
                input.facebook = url.to_string();
            }
            projects::trim(&mut input.instagram, 0, 500)?;
            if !input.instagram.is_empty() {
                let url = Url::parse(&input.instagram).map_err(|_| BAD_REQUEST)?;
                if url.scheme() != "https"
                    || !matches!(url.host_str(), Some("www.instagram.com" | "instagram.com"))
                    || !url.username().is_empty()
                    || url.password().is_some()
                    || url.port().is_some()
                {
                    return Err(BAD_REQUEST);
                }
                input.instagram = url.to_string();
            }
            if !input.whatsapp.is_empty()
                && (!(10..=15).contains(&input.whatsapp.len())
                    || input.whatsapp.starts_with('0')
                    || !input.whatsapp.bytes().all(|b| b.is_ascii_digit()))
            {
                return Err(BAD_REQUEST);
            }
            (serde_json::to_string(&input), vec![])
        }
        _ => return Err(NOT_FOUND),
    };
    if refs.into_iter().flatten().any(|id| !uuid(&id)) {
        return Err(BAD_REQUEST);
    }
    let data = data.map_err(|_| BAD_REQUEST)?;
    let previous = db
        .prepare("SELECT body FROM settings WHERE tab = ?")
        .bind(&[tab.into()])?
        .first::<String>(Some("body"))
        .await?;
    db.prepare(
        "INSERT INTO settings(tab, body) VALUES (?, ?)
        ON CONFLICT(tab) DO UPDATE SET body = excluded.body WHERE body <> excluded.body",
    )
    .bind(&[tab.into(), data.as_str().into()])?
    .run()
    .await
    .map_err(|e| {
        if e.to_string().contains("invalid_reference") {
            ApiError(
                409,
                "A imagem selecionada não está disponível para esta configuração.",
            )
        } else {
            projects::write_error(e)
        }
    })?;
    let old = previous
        .and_then(|value| serde_json::from_str::<Value>(&value).ok())
        .unwrap_or_default();
    let next: Value = serde_json::from_str(&data).map_err(|_| BAD_REQUEST)?;
    let removed: Vec<String> = old
        .as_object()
        .into_iter()
        .flat_map(|obj| obj.iter())
        .filter(|(key, value)| key.ends_with("_id") && value.is_string() && **value != next[*key])
        .filter_map(|(_, value)| value.as_str().map(str::to_owned))
        .collect();
    let cleanup = !media::delete_queued_now(db, env, &removed).await;
    response(json!({ "settings": next, "cleanupPending": cleanup }))
}
