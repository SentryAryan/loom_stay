import { SANITY_API_VERSION, SANITY_DATASET, SANITY_PROJECT_ID } from "../sanity-config";
import { ApiError } from "./api-guard";
import type { CopyActions, StayCopy, StayFacts } from "./stay-copy";

// Server only. A small client for the Sanity HTTP API that WRITES to the dataset, with the server-only
// SANITY_WRITE_TOKEN. Everything goes through one `fetch`, passed in, so the routes' logic can be tested
// with a fake. The token is read from the environment on each use and never leaves this module: a
// missing token fails closed with `write_not_configured`, and no error message carries token or body text.

export type Mutation =
  | { createIfNotExists: Record<string, unknown> }
  | { createOrReplace: Record<string, unknown> }
  | { create: Record<string, unknown> }
  | { patch: { id: string; ifRevisionID?: string; set?: Record<string, unknown>; unset?: string[] } }
  | { delete: { id: string } };

export interface SanityWriter {
  /** GROQ against the live API in the `raw` perspective, so drafts are visible. `$params` only. */
  query<T>(query: string, params?: Record<string, unknown>): Promise<T>;
  /**
   * One transaction: all mutations apply or none do. A `patch` with `ifRevisionID`, or a `create` of an
   * id that exists, that loses a race fails the whole transaction with a 409 `conflict`. Answers the
   * revision of each document the transaction wrote, by id, so a later write can be guarded against it.
   */
  mutate(mutations: Mutation[]): Promise<MutateResult>;
  /** Uploads image bytes as an asset and returns its document id (`image-<hash>-<w>x<h>-<ext>`). */
  uploadImage(bytes: ArrayBuffer | Uint8Array, contentType: string, filename: string): Promise<string>;
  copyActions(): CopyActions;
}

export interface MutateResult {
  revisions: Record<string, string>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 30_000;
// Agent Actions are served only on the experimental API version.
const AGENT_API_VERSION = "vX";

const host = `https://${SANITY_PROJECT_ID}.api.sanity.io`;

/** The write token, or a clear failure. Never logged, never put in a response. */
export function requireWriteToken(env: Record<string, string | undefined> = process.env): string {
  const token = env.SANITY_WRITE_TOKEN;
  if (!token) {
    console.error("SANITY_WRITE_TOKEN is not set: host stay and company writes are disabled.");
    throw new ApiError(503, "write_not_configured");
  }
  return token;
}

export function createSanityWriter(options: { fetch?: FetchLike; token?: string } = {}): SanityWriter {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const token = (): string => options.token ?? requireWriteToken();

  async function send(url: string, init: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${token()}`, ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "unavailable");
    }
    // Sanity answers 409 for a stale revision and for creating a document that exists: a lost race.
    if (res.status === 409) throw new ApiError(409, "conflict");
    if (!res.ok) throw new ApiError(502, "unavailable");
    return res.json().catch(() => null);
  }

  const jsonPost = (path: string, body: unknown): Promise<unknown> =>
    send(`${host}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  return {
    async query<T>(query: string, params: Record<string, unknown> = {}): Promise<T> {
      const body = (await jsonPost(`/${SANITY_API_VERSION}/data/query/${SANITY_DATASET}?perspective=raw`, { query, params })) as {
        result?: T;
      } | null;
      if (!body || body.result === undefined) throw new ApiError(502, "unavailable");
      return body.result;
    },

    async mutate(mutations: Mutation[]): Promise<MutateResult> {
      if (mutations.length === 0) return { revisions: {} };
      const body = (await jsonPost(`/${SANITY_API_VERSION}/data/mutate/${SANITY_DATASET}?returnIds=true&returnDocuments=true`, { mutations })) as {
        results?: { id?: unknown; document?: { _rev?: unknown } }[];
      } | null;
      if (!body || !Array.isArray(body.results)) throw new ApiError(502, "unavailable");
      const revisions: Record<string, string> = {};
      for (const result of body.results) {
        if (typeof result?.id === "string" && typeof result.document?._rev === "string") revisions[result.id] = result.document._rev;
      }
      return { revisions };
    },

    async uploadImage(bytes, contentType, filename): Promise<string> {
      const url = `${host}/${SANITY_API_VERSION}/assets/images/${SANITY_DATASET}?filename=${encodeURIComponent(filename)}`;
      const body = (await send(url, {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: bytes as BodyInit,
      })) as { document?: { _id?: unknown } } | null;
      const id = body?.document?._id;
      if (typeof id !== "string" || !id.startsWith("image-")) throw new ApiError(502, "unavailable");
      return id;
    },

    copyActions(): CopyActions {
      return {
        async generate({ documentId, instruction, facts }: { documentId: string; instruction: string; facts: StayFacts }) {
          const result = await jsonPost(`/${AGENT_API_VERSION}/agent/action/generate/${SANITY_DATASET}`, {
            schemaId: "_.schemas.default",
            targetDocument: { operation: "edit", _id: documentId },
            instruction,
            instructionParams: { facts: { type: "constant", value: JSON.stringify(facts) } },
            target: [
              { path: "summary", operation: "set" },
              { path: "description", operation: "set" },
              { path: "highlights", operation: "set" },
            ],
            noWrite: true,
          });
          return (result ?? {}) as Record<string, unknown>;
        },
        async claimCheck({ instruction, facts, copy }: { instruction: string; facts: StayFacts; copy: StayCopy }) {
          const result = await jsonPost(`/${AGENT_API_VERSION}/agent/action/prompt/${SANITY_DATASET}`, {
            instruction,
            instructionParams: {
              facts: { type: "constant", value: JSON.stringify(facts) },
              copy: { type: "constant", value: JSON.stringify(copy) },
            },
            format: "json",
          });
          return (result ?? {}) as Record<string, unknown>;
        },
      };
    },
  };
}
