mod auth;
mod media;
mod projects;
mod public_pages;
mod settings;

use serde::Serialize;
use serde_json::json;
use worker::*;

type ApiResult<T = Response> = std::result::Result<T, ApiError>;
struct ApiError(u16, &'static str);
impl From<worker::Error> for ApiError {
    fn from(error: worker::Error) -> Self {
        console_error!("Worker: {}", error);
        Self(500, "Não foi possível concluir a operação.")
    }
}
const NOT_FOUND: ApiError = ApiError(404, "Recurso não encontrado.");
const BAD_REQUEST: ApiError = ApiError(400, "Dados inválidos.");
const PERMISSIONS_POLICY: &str =
    "camera=(), geolocation=(), microphone=(), payment=(), usb=()";
const PUBLIC_CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const ADMIN_TURNSTILE_CSP: &str = "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

fn admin_csp(env: &Env) -> &'static str {
    // Client-side navigation can return to login without loading a new document.
    if auth::turnstile_site_key(env).is_some() {
        ADMIN_TURNSTILE_CSP
    } else {
        PUBLIC_CSP
    }
}

fn apply_security_headers(reply: Response, url: &Url, env: &Env) -> Result<Response> {
    let trimmed = url.path().trim_end_matches('/');
    let is_admin_page = trimmed == "/admin" || trimmed.starts_with("/admin/");
    let is_api = trimmed == "/api" || trimmed.starts_with("/api/");
    let is_admin_api = trimmed == "/api/admin" || trimmed.starts_with("/api/admin/");
    let is_public_media_file = !is_admin_api
        && trimmed.starts_with("/api/media/")
        && trimmed.split('/').count() == 5
        && matches!(reply.status_code(), 200 | 304);
    let is_public_views = !is_admin_api
        && trimmed.starts_with("/api/projects/")
        && trimmed.ends_with("/views");

    let headers = Headers::new();
    for (name, value) in reply.headers().entries() {
        headers.append(&name, &value)?;
    }

    headers.set("X-Content-Type-Options", "nosniff")?;
    headers.set("X-Frame-Options", "DENY")?;
    if url.scheme() == "https" {
        headers.set("Strict-Transport-Security", "max-age=31536000")?;
    } else {
        let _ = headers.delete("Strict-Transport-Security");
    }

    if is_admin_page {
        headers.set("Cache-Control", "no-store")?;
        headers.set("X-Robots-Tag", "noindex, nofollow")?;
        headers.set("Referrer-Policy", "no-referrer")?;
        headers.set("Permissions-Policy", PERMISSIONS_POLICY)?;
        headers.set("Cross-Origin-Opener-Policy", "same-origin")?;
        headers.set("Cross-Origin-Resource-Policy", "same-origin")?;
        headers.set("Content-Security-Policy", admin_csp(env))?;
    } else if is_api {
        headers.set("Referrer-Policy", "no-referrer")?;
        if is_admin_api || !is_public_media_file {
            headers.set("Cross-Origin-Resource-Policy", "same-origin")?;
        }
        if is_admin_api || is_public_views {
            match headers.get("Vary")? {
                Some(existing)
                    if existing
                        .split(',')
                        .any(|item| item.trim().eq_ignore_ascii_case("Sec-Fetch-Site")) => {}
                Some(existing) if !existing.trim().is_empty() => {
                    headers.set("Vary", &format!("{existing}, Sec-Fetch-Site"))?;
                }
                _ => {
                    headers.set("Vary", "Sec-Fetch-Site")?;
                }
            }
        }
    } else {
        headers.set("Referrer-Policy", "strict-origin-when-cross-origin")?;
        headers.set("Permissions-Policy", PERMISSIONS_POLICY)?;
        headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups")?;
        let is_html = headers
            .get("Content-Type")?
            .is_some_and(|value| value.to_ascii_lowercase().starts_with("text/html"));
        if is_html {
            headers.set("Content-Security-Policy", PUBLIC_CSP)?;
        }
    }

    Ok(reply.with_headers(headers))
}

fn response(value: impl Serialize) -> ApiResult {
    let mut response = Response::from_json(&value)?;
    response.headers_mut().set("Cache-Control", "no-store")?;
    Ok(response)
}

fn uuid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(i, byte)| {
            if [8, 13, 18, 23].contains(&i) {
                byte == b'-'
            } else {
                byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
            }
        })
}

async fn body<T: serde::de::DeserializeOwned>(req: &mut Request) -> ApiResult<T> {
    let mut data = Vec::new();
    use futures_util::StreamExt;
    let mut stream = req.stream().map_err(|_| BAD_REQUEST)?;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if data.len() + chunk.len() > 128 * 1024 {
            return Err(ApiError(413, "Dados muito grandes."));
        }
        data.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&data).map_err(|_| BAD_REQUEST)
}

#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let url = req.url()?;
    let reply = match route(req, &env).await {
        Ok(reply) => reply,
        Err(ApiError(status, message)) => {
            let mut reply = Response::from_json(&json!({ "error": message }))?.with_status(status);
            reply.headers_mut().set("Cache-Control", "no-store")?;
            reply
        }
    };
    apply_security_headers(reply, &url, &env)
}

async fn route(mut req: Request, env: &Env) -> ApiResult {
    let url = req.url()?;
    let raw_path = url.path();
    let host = url.host_str().unwrap_or("");
    let canonical = env
        .var("CANONICAL_HOST")
        .map(|v| v.to_string())
        .unwrap_or_default();
    if !canonical.is_empty() && host == format!("www.{canonical}") {
        let mut target = url.clone();
        target.set_host(Some(&canonical)).map_err(|_| BAD_REQUEST)?;
        return Ok(Response::redirect_with_status(target, 308)?);
    }
    let path = raw_path.trim_end_matches('/');
    let parts: Vec<_> = path.split('/').skip(1).collect();
    let method = req.method();
    if parts.first() == Some(&"admin") {
        if !matches!(method, Method::Get | Method::Head) {
            let mut reply =
                Response::from_json(&json!({ "error": "Método não permitido." }))?.with_status(405);
            reply.headers_mut().set("Allow", "GET, HEAD")?;
            reply.headers_mut().set("Cache-Control", "no-store")?;
            return Ok(reply);
        }
        if path != "/admin/login" {
            match auth::identity(&req, env, &env.d1("DB")?).await {
                Ok(user) => {
                    if path == "/admin/acessos" && !user.can_manage_access {
                        return Ok(Response::redirect_with_status(
                            url.join("/admin").map_err(|_| BAD_REQUEST)?,
                            302,
                        )?);
                    }
                }
                Err(ApiError(401, _)) => {
                    return Ok(Response::redirect_with_status(
                        url.join("/admin/login").map_err(|_| BAD_REQUEST)?,
                        302,
                    )?);
                }
                Err(error) => return Err(error),
            }
        }
        if method == Method::Head {
            let mut reply = Response::empty()?;
            reply
                .headers_mut()
                .set("Content-Type", "text/html; charset=utf-8")?;
            return Ok(reply);
        }
        return public_pages::shell(env, &url).await;
    }
    if raw_path == "/index.html" {
        return Ok(Response::redirect_with_status(
            url.join("/").map_err(|_| BAD_REQUEST)?,
            308,
        )?);
    }
    if matches!(method, Method::Get | Method::Head)
        && (path == "/sitemap.xml" || (parts.first() == Some(&"projetos") && parts.len() > 1))
    {
        let mut public_url = url.clone();
        if !canonical.is_empty() {
            public_url
                .set_host(Some(&canonical))
                .map_err(|_| BAD_REQUEST)?;
        }
        let origin = public_url.origin().ascii_serialization();
        let db = env.d1("DB")?;
        if path == "/sitemap.xml" {
            return public_pages::sitemap(&db, &origin, method).await;
        }
        return public_pages::project(&db, env, &url, &parts, &origin, method).await;
    }
    if parts.first() != Some(&"api") {
        return Ok(env.assets("ASSETS")?.fetch_request(req).await?);
    }
    if parts.get(1) == Some(&"admin") {
        auth::same_origin_fetch(&req, &url)?;
        if !matches!(method, Method::Get | Method::Head) {
            auth::same_origin(&req, &url)?;
        }
        let db = env.d1("DB")?;
        match (method.clone(), parts.as_slice()) {
            (Method::Get, ["api", "admin", "login"]) => {
                return response(json!({ "email_only": auth::local_email_login(&url, env) }))
            }
            (Method::Post, ["api", "admin", "login", "salt"]) => {
                return auth::login_salt(&mut req, &db).await
            }
            (Method::Post, ["api", "admin", "login"]) if auth::local_email_login(&url, env) => {
                return auth::login_local(&mut req, env, &db).await
            }
            (Method::Post, ["api", "admin", "login"]) => {
                return auth::login(&mut req, env, &db).await
            }
            (Method::Post, ["api", "admin", "logout"]) => return auth::logout(&req, &db).await,
            _ => {}
        }
        let user = auth::identity(&req, env, &db).await?;
        return match (method, parts.as_slice()) {
            (Method::Get, ["api", "admin", "session"]) => response(user),
            (Method::Get, ["api", "admin", "acessos"]) => auth::list_access(&db, &user).await,
            (Method::Post, ["api", "admin", "acessos"]) => {
                auth::create_access(&mut req, &db, &user).await
            }
            (Method::Patch, ["api", "admin", "acessos"]) => {
                auth::disable_access(&mut req, &db, &user).await
            }
            (Method::Get, ["api", "admin", "settings"]) => settings::read(&db).await,
            (Method::Patch, ["api", "admin", "settings", tab]) => {
                settings::save(&db, env, tab, &mut req).await
            }
            (Method::Get, ["api", "admin", "projects"]) => {
                projects::list(&db, None, true).await
            }
            (Method::Get, ["api", "admin", "projects", id]) if uuid(id) => {
                projects::by_id(&db, id).await
            }
            (Method::Put, ["api", "admin", "projects", id]) if uuid(id) => {
                projects::create(&db, id, &mut req).await
            }
            (Method::Patch, ["api", "admin", "projects", id]) if uuid(id) => {
                projects::save(&db, id, &mut req).await
            }
            (Method::Delete, ["api", "admin", "projects", id]) if uuid(id) => {
                projects::delete(&db, env, id).await
            }
            (Method::Delete, ["api", "admin", "projects", id, "views"]) if uuid(id) => {
                projects::clear_views(&db, id, &mut req).await
            }
            (Method::Get, ["api", "admin", "projects", id, "media"]) if uuid(id) => {
                media::gallery(&db, id, true).await
            }
            (Method::Put, ["api", "admin", "media", id]) if uuid(id) => {
                media::stage(&db, id, &mut req).await
            }
            (Method::Get, ["api", "admin", "media", id]) if uuid(id) => {
                media::info(&db, id, true).await
            }
            (Method::Delete, ["api", "admin", "media", id]) if uuid(id) => {
                media::delete(&db, env, id).await
            }
            (Method::Put, ["api", "admin", "media", id, part]) if uuid(id) => {
                media::upload(&db, env, id, part, &mut req).await
            }
            (Method::Post, ["api", "admin", "media", id, "complete"]) if uuid(id) => {
                media::complete(&db, env, id).await
            }
            (Method::Get | Method::Head, ["api", "admin", "media", id, part]) if uuid(id) => {
                media::file(&req, &db, env, id, part, true).await
            }
            _ => Err(NOT_FOUND),
        };
    }
    let db = env.d1("DB")?;
    match (method, parts.as_slice()) {
        (Method::Get, ["api", "revision"]) => {
            let revision = db
                .prepare("SELECT value FROM revision WHERE id = 1")
                .first::<i64>(Some("value"))
                .await?
                .unwrap_or(0);
            response(json!({ "revision": revision }))
        }
        (Method::Get, ["api", "settings"]) => settings::read(&db).await,
        (Method::Get, ["api", "projects"]) => {
            let category = url
                .query_pairs()
                .find(|(key, _)| key == "category")
                .map(|(_, value)| value);
            projects::list(&db, category.as_deref(), false).await
        }
        (Method::Get, ["api", "projects", slug]) => projects::by_slug(&db, slug).await,
        (Method::Post, ["api", "projects", id, "views"]) if uuid(id) => {
            auth::same_origin_fetch(&req, &url)?;
            auth::same_origin(&req, &url)?;
            projects::record_view(&db, id).await
        }
        (Method::Get, ["api", "slides"]) => projects::slides(&db).await,
        (Method::Get, ["api", "galleries", id]) if uuid(id) => media::gallery(&db, id, false).await,
        (Method::Get, ["api", "media", id]) if uuid(id) => media::info(&db, id, false).await,
        (Method::Get | Method::Head, ["api", "media", id, part]) if uuid(id) => {
            media::file(&req, &db, env, id, part, false).await
        }
        _ => Err(NOT_FOUND),
    }
}

#[event(scheduled)]
async fn scheduled(_event: ScheduledEvent, env: Env, _ctx: ScheduleContext) {
    if let Err(error) = auth::cleanup(&env).await {
        console_error!("Limpeza de sessões: {}", error.1);
    }
    if let Err(error) = media::cleanup(&env).await {
        console_error!("Limpeza R2: {:?}", error.1);
    }
}
