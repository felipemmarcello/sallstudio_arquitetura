use super::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct ProjectUrl {
    category: String,
    slug: String,
}

impl ProjectUrl {
    fn path(&self) -> String {
        format!("/projetos/{}/{}", self.category, self.slug)
    }
}

#[derive(Deserialize)]
struct ProjectPage {
    #[serde(flatten)]
    url: ProjectUrl,
    title: String,
    description: String,
    cover_id: String,
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn metadata(page: &ProjectPage, origin: &str) -> String {
    let title = html_escape(&format!("{} | Sall Studio", page.title));
    let summary = page
        .description
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let description = if summary.is_empty() {
        format!(
            "Conheça o projeto {} no portfólio do Sall Studio.",
            page.title
        )
    } else {
        summary
    };
    let description = html_escape(&description.chars().take(200).collect::<String>());
    let canonical = html_escape(&format!("{origin}{}", page.url.path()));
    let image = html_escape(&format!("{origin}/api/media/{}/original", page.cover_id));
    format!(
        "<title>{title}</title>\n\
        <meta name=\"description\" content=\"{description}\">\n\
        <meta name=\"robots\" content=\"index, follow\">\n\
        <link rel=\"canonical\" href=\"{canonical}\">\n\
        <meta property=\"og:type\" content=\"website\">\n\
        <meta property=\"og:url\" content=\"{canonical}\">\n\
        <meta property=\"og:title\" content=\"{title}\">\n\
        <meta property=\"og:description\" content=\"{description}\">\n\
        <meta property=\"og:image\" content=\"{image}\">\n\
        <meta name=\"twitter:card\" content=\"summary_large_image\">"
    )
}

pub async fn shell(env: &Env, url: &Url) -> ApiResult {
    let root = url.join("/").map_err(|_| BAD_REQUEST)?;
    let request = Request::new(root.as_str(), Method::Get)?;
    Ok(env.assets("ASSETS")?.fetch_request(request).await?)
}

pub async fn project(
    db: &D1Database,
    env: &Env,
    url: &Url,
    parts: &[&str],
    origin: &str,
    method: Method,
) -> ApiResult {
    let slug = match parts {
        ["projetos", slug] | ["projetos", _, slug] => *slug,
        _ => "",
    };
    let page = if slug.is_empty()
        || slug.len() > 124
        || !slug
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    {
        None
    } else {
        db.prepare(
            "SELECT slug, json_extract(body, '$.category') AS category, json_extract(body, '$.title') AS title,
             json_extract(body, '$.description') AS description, cover_id
             FROM projects WHERE slug = ? AND published = 1",
        )
        .bind(&[slug.into()])?
        .first::<ProjectPage>(None)
        .await?
    };
    if let Some(page) = &page {
        let path = page.url.path();
        if url.path() != path {
            let mut location = url.join(&path).map_err(|_| BAD_REQUEST)?;
            location.set_query(url.query());
            let mut redirect = Response::empty()?.with_status(308);
            redirect.headers_mut().set("Location", location.as_str())?;
            redirect.headers_mut().set("Cache-Control", "no-store")?;
            return Ok(redirect);
        }
    }
    let status = if page.is_some() { 200 } else { 404 };
    let mut reply = if method == Method::Head {
        Response::empty()?
    } else {
        let mut asset = shell(env, url).await?;
        let html = asset.text().await?;
        let head = if let Some(page) = &page {
            metadata(page, origin)
        } else {
            "<title>Projeto não encontrado | Sall Studio</title><meta name=\"robots\" content=\"noindex\">".to_string()
        };
        let (prefix, block) = html.split_once("<!--sall-metadata-->")
            .ok_or(ApiError(500, "Modelo de página indisponível."))?;
        let (_, suffix) = block.split_once("<!--/sall-metadata-->")
            .ok_or(ApiError(500, "Modelo de página indisponível."))?;
        Response::from_html(format!("{prefix}{head}{suffix}"))?
    }.with_status(status);
    reply
        .headers_mut()
        .set("Content-Type", "text/html; charset=utf-8")?;
    reply.headers_mut().set("Cache-Control", "no-cache")?;
    Ok(reply)
}

pub async fn sitemap(db: &D1Database, origin: &str, method: Method) -> ApiResult {
    let mut response = if method == Method::Head {
        Response::empty()?
    } else {
        let projects = db
            .prepare(
                "SELECT slug, json_extract(body, '$.category') AS category FROM projects
             WHERE published = 1 ORDER BY slug",
            )
            .all()
            .await?
            .results::<ProjectUrl>()?;
        let mut xml = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
        for path in ["/", "/projetos", "/sobre-nos", "/contato"]
            .map(str::to_string)
            .into_iter()
            .chain(projects.iter().map(ProjectUrl::path))
        {
            xml.push_str(&format!(
                "<url><loc>{}</loc></url>",
                html_escape(&format!("{origin}{path}"))
            ));
        }
        xml.push_str("</urlset>");
        Response::ok(xml)?
    };
    response
        .headers_mut()
        .set("Content-Type", "application/xml; charset=utf-8")?;
    response.headers_mut().set("Cache-Control", "no-store")?;
    Ok(response)
}
