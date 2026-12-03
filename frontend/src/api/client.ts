const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export type ApiError = Error & { status?: number; detail?: unknown };

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api${path}`, { ...init, headers });
  } catch (cause) {
    const error = new Error(
      `Cannot reach the CareerRadar API${API_BASE ? ` at ${API_BASE}` : ""}. Check VITE_API_URL and backend CORS.`,
    ) as ApiError;
    error.cause = cause;
    throw error;
  }

  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body ? body.detail : body;
    const message = typeof detail === "string" ? detail : `API request failed (${response.status})`;
    const error = new Error(message) as ApiError;
    error.status = response.status;
    error.detail = detail;
    throw error;
  }
  return body as T;
}

export function uploadPdf<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  return api<T>(path, { method: "POST", body: form });
}

export function sseUrl(path: string): string {
  return `${API_BASE}/api${path}`;
}
