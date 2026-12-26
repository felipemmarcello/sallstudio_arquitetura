export class ApiError extends Error {
  constructor(public status: number, message: string, public turnstileSiteKey?: string) { super(message); }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api" + path, {
    method, cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 401 && path.startsWith("/admin/") &&
        !["/admin/login", "/admin/login/salt", "/admin/session"].includes(path)) {
      window.dispatchEvent(new Event("sall:session-expired"));
    }
    const result = await response.json().catch(() => null);
    const turnstileSiteKey = path === "/admin/login" && response.status === 429 && typeof result?.turnstile_site_key === "string"
      ? result.turnstile_site_key : undefined;
    throw new ApiError(response.status, result?.error || "Não foi possível concluir a operação.", turnstileSiteKey);
  }
  return response.json();
}

