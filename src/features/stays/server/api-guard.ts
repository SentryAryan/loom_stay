import { verifyToken } from "@clerk/backend";

import { hasPermission, readOrgClaims } from "../../host/server/host-claims";

// Server only. Every API route starts with requireSignedIn, then enforceRateLimit, and answers
// errors with errorResponse: a short code and a status, never model text, query text or a stack.

export type ApiErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 502 | 503;

export class ApiError extends Error {
  readonly status: ApiErrorStatus;

  constructor(status: ApiErrorStatus, code: string) {
    super(code);
    this.status = status;
  }
}

const HOST_ACCESS_PER_MINUTE = 120;

/** Checks the Clerk session token and returns the user id. */
export async function requireSignedIn(request: Request): Promise<string> {
  return (await requireSession(request)).userId;
}

/** Same check, also returning the session id (the `sid` claim) for routes that look at the session. */
export async function requireSession(request: Request): Promise<{ userId: string; sessionId: string | null }> {
  const { userId, sessionId } = await verifyBearer(request);
  return { userId, sessionId };
}

/**
 * Host routes: a signed-in guest whose active organization has the permission. 401 when signed out,
 * 403 when there is no active organization or the role lacks the permission. The organization id
 * comes only from the verified token, never from the request.
 */
export async function requireHostSession(
  request: Request,
  permission: string,
): Promise<{ userId: string; orgId: string; role: string; permissions: ReadonlySet<string> }> {
  const { userId, claims } = await verifyBearer(request);
  // Limited before the permission check so a guest with no organization cannot hammer the 403 path.
  enforceRateLimit(userId, "host-access", HOST_ACCESS_PER_MINUTE);
  const org = readOrgClaims(claims);
  if (!org || !hasPermission(org, permission)) throw new ApiError(403, "forbidden");
  return { userId, orgId: org.orgId, role: org.role, permissions: org.permissions };
}

async function verifyBearer(
  request: Request,
): Promise<{ userId: string; sessionId: string | null; claims: Record<string, unknown> }> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  if (!token) throw new ApiError(401, "unauthorized");
  // verifyToken throws on a bad, expired or malformed token and returns the token's claims when it
  // is good. Both result shapes are read here (claims directly, or wrapped in `data`) so a change in
  // the Clerk package cannot silently let an unreadable result through.
  const verified = (await verifyToken(token, { secretKey }).catch(() => null)) as unknown as {
    sub?: unknown;
    sid?: unknown;
    data?: { sub?: unknown; sid?: unknown };
    errors?: unknown;
  } | null;
  if (!verified || verified.errors) throw new ApiError(401, "unauthorized");
  const subject = verified.data?.sub ?? verified.sub;
  if (typeof subject !== "string" || !subject) throw new ApiError(401, "unauthorized");
  const sid = verified.data?.sid ?? verified.sid;
  const claims = (verified.data ?? verified) as Record<string, unknown>;
  return { userId: subject, sessionId: typeof sid === "string" ? sid : null, claims };
}

// Per server instance and best effort (a serverless host may run several instances), so it stops
// a runaway client, not a determined attacker. Keys are `bucket:userId`, values are hit times.
const MAX_TRACKED_KEYS = 5_000;
const hits = new Map<string, number[]>();

export function enforceRateLimit(userId: string, bucket: string, limit: number, windowMs = 60_000): void {
  const now = Date.now();
  const key = `${bucket}:${userId}`;
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) throw new ApiError(429, "too_many_requests");
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_TRACKED_KEYS) {
    for (const [oldKey, times] of hits) {
      if (times.every((time) => now - time >= windowMs)) hits.delete(oldKey);
    }
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
  return Response.json({ error: "unexpected" }, { status: 502 });
}
