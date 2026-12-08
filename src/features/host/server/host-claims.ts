// Server only. Reads the active organization out of a verified Clerk session token.
// Clerk v2 tokens are compact: `o.id`, `o.rol` (no "org:" prefix), `o.per` (action names), `o.fpm`
// (one bitmask per organization feature, bit j = action `per[j]`) and `fea` (features, `o:` = org,
// `u:` = user). Older tokens use `org_id`, `org_role` and `org_permissions`; both shapes are read.
// Anything unreadable grants nothing.

export interface OrgClaims {
  orgId: string;
  role: string;
  permissions: ReadonlySet<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function splitList(value: unknown): string[] {
  return typeof value === "string" && value ? value.split(",").map((part) => part.trim()) : [];
}

function withOrgPrefix(role: string): string {
  return role.startsWith("org:") ? role : `org:${role}`;
}

// Bit decoding is limited to the first 31 actions so JavaScript's 32-bit shifts cannot wrap around.
const MAX_ACTION_BITS = 31;

function compactPermissions(payload: Record<string, unknown>, org: Record<string, unknown>): Set<string> {
  const granted = new Set<string>();
  const entries = splitList(payload.fea);
  // How `fpm` lines up with a list that also holds user features is unverified, so a mixed list
  // grants nothing (fails closed) until it is confirmed against a real token.
  if (entries.length === 0 || !entries.every((entry) => entry.startsWith("o:"))) return granted;
  const features = entries.map((entry) => entry.slice(2));
  const actions = splitList(org.per);
  const masks = splitList(org.fpm);
  features.forEach((feature, index) => {
    const raw = masks[index] ?? "";
    if (!/^\d{1,10}$/.test(raw)) return;
    const mask = Number(raw);
    if (!Number.isSafeInteger(mask) || mask > 0x7fffffff) return;
    actions.slice(0, MAX_ACTION_BITS).forEach((action, bit) => {
      if (feature && action && (mask >> bit) & 1) granted.add(`org:${feature}:${action}`);
    });
  });
  return granted;
}

function readCompact(payload: Record<string, unknown>): OrgClaims | null {
  const org = payload.o;
  if (!isRecord(org) || typeof org.id !== "string" || !org.id) return null;
  if (typeof org.rol !== "string" || !org.rol) return null;
  return { orgId: org.id, role: withOrgPrefix(org.rol), permissions: compactPermissions(payload, org) };
}

function readLegacy(payload: Record<string, unknown>): OrgClaims | null {
  if (typeof payload.org_id !== "string" || !payload.org_id) return null;
  if (typeof payload.org_role !== "string" || !payload.org_role) return null;
  const listed = Array.isArray(payload.org_permissions) ? payload.org_permissions : [];
  const permissions = new Set(listed.filter((entry): entry is string => typeof entry === "string"));
  return { orgId: payload.org_id, role: withOrgPrefix(payload.org_role), permissions };
}

/** The active organization of a verified token, or null when the guest has none. */
export function readOrgClaims(payload: unknown): OrgClaims | null {
  if (!isRecord(payload)) return null;
  // A token with a compact `o` claim is read only that way: a malformed one never falls back to legacy claims.
  return "o" in payload ? readCompact(payload) : readLegacy(payload);
}

export function hasPermission(claims: OrgClaims | null, permission: string): boolean {
  return claims !== null && claims.permissions.has(permission);
}
