(function () {
  try {
    var saved = JSON.parse(localStorage.getItem("sall:favicon:v1") || "null");
    if (!saved || typeof saved.href !== "string" || saved.href.length > 4096) return;
    var url = new URL(saved.href, location.origin);
    if (url.origin !== location.origin || url.username || url.password ||
        !/^\/api\/media\/[\da-f-]{36}\/original$/.test(url.pathname)) return;
    var icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = url.href;
  } catch { /* Storage may be disabled. */ }
})();
