import { API_URL, ApiError, api, freshToken } from "./api";

/** The phrase the API requires before it deletes an account. */
export const DELETE_PHRASE = "DELETE";
const FALLBACK_NAME = "ai-software-modernizer-my-data.json";

function filename(disposition: string | null): string {
  const match = disposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return match ? decodeURIComponent(match[1]) : FALLBACK_NAME;
}

/** Download everything the service holds about the signed-in person (a plain link cannot send the bearer token). */
export async function downloadMyData(): Promise<string> {
  const token = await freshToken();
  const res = await fetch(`${API_URL}/api/v1/me/export`, {
    headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.code ?? `http_${res.status}`, data.title ?? res.statusText, data.detail, data);
  }
  const blob = await res.blob();
  const name = filename(res.headers.get("content-disposition"));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

/** Delete the signed-in person's account. Not tied to an organization, so no organization header is sent. */
export function deleteMyAccount(confirmation: string): Promise<void> {
  return api<void>("/api/v1/me", { method: "DELETE", body: { confirmation }, org: false });
}

/** What to tell the person when deletion is refused. A conflict's detail already names the organizations. */
export function deleteErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return error.detail || "You are the only owner of an organization. Make someone else an owner or delete the organization first.";
    if (error.status === 422) return `Type ${DELETE_PHRASE} in capital letters to confirm.`;
    if (error.status === 401) return "Your session has ended. Sign in again, then try once more.";
    return error.detail || error.title || "Your account could not be deleted. Try again.";
  }
  return error instanceof Error && error.message ? error.message : "Your account could not be deleted. Try again.";
}
