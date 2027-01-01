import type { Invitation } from "./api";

const pendingKey = "acf.pendingInvitation";
export const validInvite = (token: string) => /^[\w-]{20,200}$/.test(token);

export function invitationPath(token: string) {
  // Fragments stay out of request URLs and server logs.
  return "/accept/#token=" + encodeURIComponent(token);
}

export function rememberInvitation(token: string) {
  if (!validInvite(token)) return;
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({ token, until: Date.now() + 15 * 60_000 }));
  } catch { /* The original invitation still works if storage is disabled. */ }
}

export function takeInvitation(): string | null {
  try {
    const raw = sessionStorage.getItem(pendingKey);
    sessionStorage.removeItem(pendingKey);
    if (!raw) return null;
    const { token, until } = JSON.parse(raw);
    if (typeof token === "string" && validInvite(token) && until > Date.now()) return invitationPath(token);
  } catch { /* Ignore malformed or unavailable session storage. */ }
  return null;
}

export function pendingInvitation(item: Invitation) {
  return !item.revoked_at && !item.accepted_at && Date.parse(item.expires_at) > Date.now();
}

const joinedKey = "acf.joined";

/** Remembers, for the next page only, that the person just joined an organization, so the dashboard can say so. */
export function noteJoined(organizationId: string) {
  try { sessionStorage.setItem(joinedKey, organizationId); } catch { /* The dashboard still opens; only the welcome line is lost. */ }
}

export function takeJoined(): string | null {
  try {
    const id = sessionStorage.getItem(joinedKey);
    sessionStorage.removeItem(joinedKey);
    return id;
  } catch { return null; }
}
