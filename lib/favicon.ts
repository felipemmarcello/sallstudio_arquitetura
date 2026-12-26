export function applyLoadedFavicon(href: string) {
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icon) return;
  icon.href = href;
  try {
    // favicon-bootstrap.js restores this before the application starts.
    const url = new URL(href, location.origin);
    if (url.origin === location.origin && url.pathname === "/favicon.svg") {
      localStorage.removeItem("sall:favicon:v1");
    } else {
      localStorage.setItem("sall:favicon:v1", JSON.stringify({ href }));
    }
  } catch { /* The icon still updates when browser storage is unavailable. */ }
}
