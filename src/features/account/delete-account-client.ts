import { apiUrl } from "@/features/stays/api-url";

export type DeleteResult =
  | "deleted"
  | "password_required"
  | "wrong_password"
  | "recent_sign_in_required"
  | "upcoming_bookings"
  | "owns_organization"
  | "rate_limited"
  | "failed";

type GetToken = () => Promise<string | null>;

const KNOWN_ERRORS: readonly string[] = ["password_required", "wrong_password", "recent_sign_in_required", "upcoming_bookings", "owns_organization"];

/** Asks our server to delete the signed-in guest's account. Never throws; the result says why it failed. */
export async function requestAccountDeletion(getToken: GetToken, password?: string): Promise<DeleteResult> {
  const url = apiUrl("/api/delete-account");
  if (!url) return "failed";
  try {
    const token = await getToken();
    if (!token) return "failed";
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirm: "DELETE", ...(password ? { password } : {}) }),
    });
    if (res.ok) return "deleted";
    if (res.status === 429) return "rate_limited";
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    const code = body?.error ?? "";
    return KNOWN_ERRORS.includes(code) ? (code as DeleteResult) : "failed";
  } catch {
    return "failed";
  }
}
