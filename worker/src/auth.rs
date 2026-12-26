use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as BASE64, Engine};
use js_sys::{Reflect, Uint8Array};
use serde::Deserialize;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;
use web_sys::Crypto;

pub const UNAUTHORIZED: ApiError = ApiError(401, "Acesso administrativo não autorizado.");
const FORBIDDEN: ApiError = ApiError(403, "Apenas o administrador geral pode gerenciar acessos.");
const UNAVAILABLE: ApiError = ApiError(503, "O acesso administrativo está indisponível.");
const INVALID_LOGIN: ApiError =
    ApiError(401, "Não foi possível entrar. Confira o e-mail e a senha.");
const RATE_LIMITED: ApiError = ApiError(
    429,
    "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
);
const TURNSTILE_ACTION: &str = "admin_login";
const SESSION_SECONDS: u32 = 8 * 60 * 60;

#[derive(Deserialize)]
struct Login {
    email: String,
    password_key: String,
    turnstile_token: Option<String>,
}

#[derive(Deserialize)]
struct TurnstileResult {
    success: bool,
    hostname: Option<String>,
    action: Option<String>,
}

#[derive(Deserialize)]
struct AccountEmail {
    email: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewAccount {
    email: String,
    salt: String,
    password_key: String,
}

#[derive(Deserialize)]
struct LoginSalt {
    salt: Option<String>,
    fallback_seed: String,
}

#[derive(Deserialize)]
struct Account {
    email: String,
    disabled_at: Option<u64>,
}

impl Account {
    fn data(self) -> serde_json::Value {
        json!({ "email": self.email, "disabled": self.disabled_at.is_some() })
    }
}

#[derive(Serialize)]
pub struct User {
    pub email: String,
    pub can_manage_access: bool,
}

#[derive(Deserialize)]
struct Credential {
    salt: String,
    verifier: String,
}

fn crypto() -> ApiResult<Crypto> {
    Reflect::get(&js_sys::global(), &"crypto".into())
        .map_err(|_| UNAVAILABLE)?
        .dyn_into()
        .map_err(|_| UNAVAILABLE)
}

fn generate<const N: usize>() -> ApiResult<[u8; N]> {
    let mut bytes = [0; N];
    crypto()?
        .get_random_values_with_u8_array(&mut bytes)
        .map_err(|_| UNAVAILABLE)?;
    Ok(bytes)
}

async fn digest(input: &str) -> ApiResult<String> {
    let promise = crypto()?
        .subtle()
        .digest_with_str_and_buffer_source("SHA-256", &Uint8Array::from(input.as_bytes()))
        .map_err(|_| UNAVAILABLE)?;
    Ok(BASE64
        .encode(Uint8Array::new(&JsFuture::from(promise).await.map_err(|_| UNAVAILABLE)?).to_vec()))
}

fn owner_email(env: &Env) -> ApiResult<String> {
    let raw = env
        .secret("ADMIN_EMAIL")
        .map(|value| value.to_string())
        .or_else(|_| env.var("ADMIN_EMAIL").map(|value| value.to_string()))
        .map_err(|_| UNAVAILABLE)?;
    normalized_email(&raw).ok_or(UNAVAILABLE)
}

pub(super) fn normalized_email(input: &str) -> Option<String> {
    let input = input.trim();
    let (local, domain) = input.split_once('@')?;
    if input.len() > 254
        || local.is_empty()
        || local.len() > 64
        || domain.is_empty()
        || !local
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".!#$%&'*+-/=?^_`{|}~".contains(&byte))
        || !domain.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        })
    {
        return None;
    }
    Some(input.to_ascii_lowercase())
}

fn valid_encoded(value: &str, length: usize) -> bool {
    value.len() == (length * 8).div_ceil(6)
        && BASE64
            .decode(value)
            .is_ok_and(|bytes| bytes.len() == length)
}

async fn verifier(salt: &str, password_key: &str) -> ApiResult<String> {
    digest(&format!("{salt}:{password_key}")).await
}

fn user(env: &Env, email: String) -> ApiResult<User> {
    Ok(User {
        can_manage_access: email == owner_email(env)?,
        email,
    })
}

pub fn require_owner(user: &User) -> ApiResult<()> {
    user.can_manage_access.then_some(()).ok_or(FORBIDDEN)
}

fn cookie(req: &Request) -> ApiResult<Option<String>> {
    let name = if req.url()?.scheme() == "https" {
        "__Host-sallstudio_session"
    } else {
        "sallstudio_local_session"
    };
    let header = req.headers().get("Cookie")?.unwrap_or_default();
    Ok(header.split(';').find_map(|pair| {
        let (key, value) = pair.trim().split_once('=')?;
        (key == name
            && value.len() == 43
            && value
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_')))
        .then(|| value.to_owned())
    }))
}

fn set_cookie(req: &Request, response: &mut Response, value: &str, age: u32) -> ApiResult<()> {
    let (name, secure) = if req.url()?.scheme() == "https" {
        ("__Host-sallstudio_session", "; Secure")
    } else {
        ("sallstudio_local_session", "")
    };
    response.headers_mut().append(
        "Set-Cookie",
        &format!("{name}={value}; Max-Age={age}; Path=/; HttpOnly; SameSite=Strict{secure}"),
    )?;
    Ok(())
}

pub async fn identity(req: &Request, env: &Env, db: &D1Database) -> ApiResult<User> {
    let token = cookie(req)?.ok_or(UNAUTHORIZED)?;
    let hash = digest(&token).await?;
    let email = db
        .prepare(
            "SELECT s.email FROM admin_sessions s JOIN admin_credentials c ON c.email = s.email
             WHERE s.token_hash = ? AND s.expires_at > unixepoch() AND c.disabled_at IS NULL",
        )
        .bind(&[hash.into()])?
        .first::<String>(Some("email"))
        .await?
        .ok_or(UNAUTHORIZED)?;
    let user = user(env, email)?;
    if local_email_login(&req.url()?, env) && !user.can_manage_access {
        return Err(UNAUTHORIZED);
    }
    Ok(user)
}

async fn create_session(
    req: &Request,
    db: &D1Database,
    user: User,
    verifier: Option<&str>,
) -> ApiResult {
    let token = BASE64.encode(generate::<32>()?);
    let hash = digest(&token).await?;
    let inserted = db
        .prepare(
            "INSERT INTO admin_sessions(token_hash, email, expires_at)
         SELECT ?, email, unixepoch() + ? FROM admin_credentials
         WHERE email = ? AND disabled_at IS NULL AND verifier = COALESCE(?, verifier) RETURNING email",
        )
        .bind(&[
            hash.into(),
            SESSION_SECONDS.into(),
            user.email.as_str().into(),
            verifier.map_or(wasm_bindgen::JsValue::NULL, Into::into),
        ])?
        .first::<String>(Some("email"))
        .await?;
    if inserted.is_none() {
        return Err(INVALID_LOGIN);
    }
    let mut reply = response(user)?;
    set_cookie(req, &mut reply, &token, SESSION_SECONDS)?;
    Ok(reply)
}

async fn within_limit(db: &D1Database, scope: String, max: u32) -> ApiResult<bool> {
    let count = db.prepare(
        "INSERT INTO admin_login_limits(scope, window, attempts) VALUES (?1, unixepoch() / 300, 1)
         ON CONFLICT(scope) DO UPDATE SET attempts = CASE WHEN window = excluded.window THEN attempts + 1 ELSE 1 END,
         window = excluded.window WHERE window <> excluded.window OR attempts < ?2 RETURNING attempts"
    ).bind(&[scope.into(), max.into()])?.first::<u32>(Some("attempts")).await?;
    Ok(count.is_some())
}

async fn limit(db: &D1Database, scope: String, max: u32) -> ApiResult<()> {
    if !within_limit(db, scope, max).await? {
        return Err(RATE_LIMITED);
    }
    Ok(())
}

async fn limit_login_ip(req: &Request, db: &D1Database) -> ApiResult<()> {
    let ip = req.headers().get("CF-Connecting-IP")?.unwrap_or_default();
    limit(db, format!("ip:{}", digest(&ip).await?), 8).await
}

pub fn turnstile_site_key(env: &Env) -> Option<String> {
    let site_key = env.var("TURNSTILE_SITE_KEY").ok()?.to_string();
    let secret = env.secret("TURNSTILE_SECRET").ok()?.to_string();
    (!site_key.is_empty() && !secret.is_empty()).then_some(site_key)
}

async fn verify_turnstile(req: &Request, env: &Env, token: &str) -> ApiResult<bool> {
    if token.is_empty() || token.len() > 2048 {
        return Ok(false);
    }
    let secret = env.secret("TURNSTILE_SECRET")?.to_string();
    let mut payload = json!({ "secret": secret, "response": token });
    if let Some(ip) = req
        .headers()
        .get("CF-Connecting-IP")?
        .filter(|ip| !ip.is_empty())
    {
        payload["remoteip"] = ip.into();
    }
    let headers = Headers::new();
    headers.set("Content-Type", "application/json")?;
    let verify = Request::new_with_init(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        RequestInit::new()
            .with_method(Method::Post)
            .with_redirect(RequestRedirect::Manual)
            .with_headers(headers)
            .with_body(Some(payload.to_string().into())),
    )?;
    let mut reply = Fetch::Request(verify)
        .send()
        .await
        .map_err(|_| UNAVAILABLE)?;
    if reply.status_code() != 200 {
        return Err(UNAVAILABLE);
    }
    let result: TurnstileResult = reply.json().await.map_err(|_| UNAVAILABLE)?;
    Ok(result.success
        && result.hostname.is_some()
        && result.hostname.as_deref() == req.url()?.host_str()
        && result.action.as_deref() == Some(TURNSTILE_ACTION))
}

pub async fn login(req: &mut Request, env: &Env, db: &D1Database) -> ApiResult {
    let input: Login = body(req).await?;
    let claimed = normalized_email(&input.email).ok_or(INVALID_LOGIN)?;
    if !valid_encoded(&input.password_key, 32) {
        return Err(INVALID_LOGIN);
    }
    limit_login_ip(req, db).await?;
    if !within_limit(db, format!("account:{}", digest(&claimed).await?), 40).await? {
        let site_key = turnstile_site_key(env).ok_or(RATE_LIMITED)?;
        let verified = match input.turnstile_token.as_deref() {
            Some(token) => verify_turnstile(req, env, token).await?,
            None => false,
        };
        if !verified {
            return Ok(response(json!({
                "error": "Conclua a verificação de segurança para tentar entrar novamente.",
                "turnstile_site_key": site_key,
            }))?
            .with_status(429));
        }
    }
    let stored = db
        .prepare(
            "SELECT salt, verifier FROM admin_credentials WHERE email = ? AND disabled_at IS NULL",
        )
        .bind(&[claimed.as_str().into()])?
        .first::<Credential>(None)
        .await?
        .ok_or(INVALID_LOGIN)?;

    let expected = BASE64.decode(&stored.verifier).map_err(|_| UNAVAILABLE)?;
    let actual = BASE64
        .decode(verifier(&stored.salt, &input.password_key).await?)
        .map_err(|_| UNAVAILABLE)?;
    if expected.len() != 32
        || actual
            .iter()
            .zip(expected)
            .fold(0, |acc, (a, b)| acc | (a ^ b))
            != 0
    {
        return Err(INVALID_LOGIN);
    }
    create_session(req, db, user(env, claimed)?, Some(&stored.verifier)).await
}

pub async fn login_local(req: &mut Request, env: &Env, db: &D1Database) -> ApiResult {
    let input: AccountEmail = body(req).await?;
    let email = normalized_email(&input.email).ok_or(INVALID_LOGIN)?;
    limit_login_ip(req, db).await?;
    let user = user(env, email)?;
    if !user.can_manage_access {
        return Err(ApiError(
            401,
            "Use o e-mail do administrador para entrar no painel local.",
        ));
    }

    // Sessions reference a D1 account. A new local row has no usable password.
    db.prepare(
        "INSERT INTO admin_credentials (email, salt, verifier) VALUES (?, ?, ?)
         ON CONFLICT(email) DO NOTHING",
    )
    .bind(&[
        user.email.as_str().into(),
        BASE64.encode(generate::<24>()?).into(),
        BASE64.encode(generate::<32>()?).into(),
    ])?
    .run()
    .await?;
    create_session(req, db, user, None).await
}

pub async fn login_salt(req: &mut Request, db: &D1Database) -> ApiResult {
    let input: AccountEmail = body(req).await?;
    let claimed = normalized_email(&input.email).ok_or(INVALID_LOGIN)?;
    let ip = req.headers().get("CF-Connecting-IP")?.unwrap_or_default();
    limit(db, format!("salt-ip:{}", digest(&ip).await?), 16).await?;
    let config = db
        .prepare(
            "SELECT (SELECT salt FROM admin_credentials WHERE email = ?) AS salt, fallback_seed
         FROM admin_auth_config WHERE id = 1",
        )
        .bind(&[claimed.as_str().into()])?
        .first::<LoginSalt>(None)
        .await?
        .ok_or(UNAVAILABLE)?;
    // Keep the fallback stable per email, with the same encoding and length as a real salt.
    let fallback = digest(&format!("{claimed}:{}", config.fallback_seed)).await?;
    response(json!({ "salt": config.salt.as_deref().unwrap_or(&fallback[..32]) }))
}

pub async fn list_access(db: &D1Database, user: &User) -> ApiResult {
    require_owner(user)?;
    let rows = db
        .prepare("SELECT email, disabled_at FROM admin_credentials ORDER BY email = ? DESC, email")
        .bind(&[user.email.as_str().into()])?
        .all()
        .await?;
    response(
        rows.results::<Account>()?
            .into_iter()
            .map(Account::data)
            .collect::<Vec<_>>(),
    )
}

pub async fn create_access(req: &mut Request, db: &D1Database, user: &User) -> ApiResult {
    require_owner(user)?;
    let input: NewAccount = body(req).await?;
    let email = normalized_email(&input.email).ok_or(ApiError(400, "Informe um e-mail válido."))?;
    if !valid_encoded(&input.salt, 24) || !valid_encoded(&input.password_key, 32) {
        return Err(BAD_REQUEST);
    }
    let verifier = verifier(&input.salt, &input.password_key).await?;
    let created = db
        .prepare(
            "INSERT INTO admin_credentials (email, salt, verifier) VALUES (?, ?, ?)
         ON CONFLICT(email) DO NOTHING RETURNING email, disabled_at",
        )
        .bind(&[email.into(), input.salt.into(), verifier.into()])?
        .first::<Account>(None)
        .await?
        .ok_or(ApiError(409, "Já existe uma conta com esse e-mail."))?;
    Ok(response(created.data())?.with_status(201))
}

pub async fn disable_access(req: &mut Request, db: &D1Database, user: &User) -> ApiResult {
    require_owner(user)?;
    let input: AccountEmail = body(req).await?;
    let email = normalized_email(&input.email).ok_or(BAD_REQUEST)?;
    if email == user.email {
        return Err(ApiError(
            409,
            "A conta do administrador geral deve permanecer ativa.",
        ));
    }
    let account = db
        .prepare(
            "UPDATE admin_credentials SET disabled_at = COALESCE(disabled_at, unixepoch())
         WHERE email = ? RETURNING email, disabled_at",
        )
        .bind(&[email.into()])?
        .first::<Account>(None)
        .await?
        .ok_or(NOT_FOUND)?;
    response(account.data())
}

pub async fn logout(req: &Request, db: &D1Database) -> ApiResult {
    if let Some(token) = cookie(req)? {
        let hash = digest(&token).await?;
        db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?")
            .bind(&[hash.into()])?
            .run()
            .await?;
    }
    let mut reply = response(json!({}))?;
    set_cookie(req, &mut reply, "", 0)?;
    reply.headers_mut().set("Clear-Site-Data", "\"cache\"")?;
    Ok(reply)
}

fn local_http(url: &Url) -> bool {
    url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
}

pub fn local_email_login(url: &Url, env: &Env) -> bool {
    local_http(url)
        && env
            .var("LOCAL_EMAIL_LOGIN")
            .is_ok_and(|flag| flag.to_string() == "true")
}

pub fn same_origin_fetch(req: &Request, url: &Url) -> ApiResult<()> {
    let Some(site) = req.headers().get("Sec-Fetch-Site")? else {
        return Ok(());
    };
    let site = site.trim();
    if site.eq_ignore_ascii_case("same-origin") {
        return Ok(());
    }
    if local_http(url)
        && site.eq_ignore_ascii_case("same-site")
        && req.headers().get("Origin")?.is_some_and(|origin| {
            matches!(
                origin.as_str(),
                "http://127.0.0.1:5173" | "http://localhost:5173"
            )
        })
    {
        return Ok(());
    }
    Err(ApiError(403, "Origem da requisição não permitida."))
}

pub fn same_origin(req: &Request, url: &Url) -> ApiResult<()> {
    let origin = req.headers().get("Origin")?.ok_or(UNAUTHORIZED)?;
    if origin == url.origin().ascii_serialization()
        || (local_http(url)
            && matches!(
                origin.as_str(),
                "http://127.0.0.1:5173" | "http://localhost:5173"
            ))
    {
        Ok(())
    } else {
        Err(UNAUTHORIZED)
    }
}

pub async fn cleanup(env: &Env) -> ApiResult<()> {
    let db = env.d1("DB")?;
    db.batch(vec![
        db.prepare("DELETE FROM admin_sessions WHERE expires_at <= unixepoch()"),
        db.prepare("DELETE FROM admin_login_limits WHERE window < unixepoch() / 300 - 1"),
    ])
    .await?;
    Ok(())
}
