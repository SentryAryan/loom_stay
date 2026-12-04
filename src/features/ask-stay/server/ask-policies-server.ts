import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError, generateText, Output } from "ai";

import { ApiError } from "../../stays/server/api-guard";
import {
  parseOutline,
  pathsSchema,
  resultText,
  toPolicyEntry,
  type PolicyEntry,
  type PolicyOutline,
} from "../policy-entries";

// Server only: imported by src/app/api/ask-policies+api.ts and nothing in the app bundle.
// The model only chooses entry paths from the Knowledge Base outline. Code reads those entries from
// the Sanity Context endpoint and returns their text; nothing the model writes reaches the guest.

const MODEL_ID = "openrouter/free";

// A model call is never cut short for being slow (same reasoning as understand-search-server.ts);
// only a stuck one is freed. The app waits slightly longer (ask-policies-client.ts).
const STUCK_MODEL_CALL_MS = 90_000;
const KB_CALL_LIMIT_MS = 20_000;
const OUTLINE_TTL_MS = 10 * 60 * 1000;

export interface PolicyAnswer {
  entries: PolicyEntry[];
  knowledgeBase: string;
}

interface CachedOutline {
  outline: PolicyOutline;
  /** The endpoint's own description of the Knowledge Base, given to the model as context. */
  contextText: string;
  expiresAt: number;
}

type ToolCall = (name: string, args: Record<string, unknown>) => Promise<string>;

let cachedOutline: CachedOutline | null = null;

function systemPrompt({ outline, contextText }: CachedOutline): string {
  return `You choose which entries of a rental app's guest-policy Knowledge Base answer a guest's question.
Answer only with the JSON object asked for. Rules:
- paths: only the entries whose content directly answers the question, most relevant first; do not add an entry just because it is loosely related. At most 3. Use only these paths: ${outline.paths.join(", ")}.
- Return an empty list when no entry covers the question, or when it asks for a detail only one stay's own listing holds (its price, amenities, Wi-Fi, address). Questions about policies and rules that an entry describes (pets, parties, smoking, check-in and check-out, cancellation, refunds) ARE covered, even when the entry says the details vary by stay. Never guess.
- You never write an answer; the entries are shown to the guest as they are.

What the Knowledge Base covers:
${contextText}`;
}

// The endpoint speaks JSON-RPC over HTTP: one POST per tool call, no session needed.
class KbHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`http ${status}`);
    this.status = status;
  }
}

function parseRpcBody(contentType: string, body: string): unknown {
  if (!contentType.includes("text/event-stream")) return JSON.parse(body);
  const data = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .filter(Boolean);
  return JSON.parse(data[data.length - 1] ?? "null");
}

function makeToolCall(url: string, token: string): ToolCall {
  let nextId = 1;
  return async (name, args) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(KB_CALL_LIMIT_MS),
    });
    if (!response.ok) throw new KbHttpError(response.status);
    const parsed = parseRpcBody(response.headers.get("content-type") ?? "", await response.text()) as {
      result?: { isError?: boolean };
      error?: unknown;
    } | null;
    if (!parsed || parsed.error || parsed.result?.isError) throw new Error("rpc error");
    const text = resultText(parsed.result);
    if (text === null) throw new Error("empty result");
    return text;
  };
}

type KbStage = "outline" | "read";

// Runs one Knowledge Base step. A failure becomes a short code that names the step (kb_outline_failed,
// kb_read_failed) or says the credentials were refused (kb_auth_failed); the error's own message goes
// to the server log only. Messages from this code carry no token or entry text.
async function inStage<T>(stage: KbStage, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : "unknown";
    console.warn(`ask-policies: knowledge base ${stage} failed`, detail);
    if (error instanceof KbHttpError && (error.status === 401 || error.status === 403)) {
      throw new ApiError(502, "kb_auth_failed");
    }
    throw new ApiError(502, `kb_${stage}_failed`);
  }
}

async function readOutline(call: ToolCall): Promise<CachedOutline> {
  if (cachedOutline && cachedOutline.expiresAt > Date.now()) return cachedOutline;
  const contextText = await call("initial_context", {});
  const outline = parseOutline(contextText);
  if (!outline) throw new Error("outline not readable");
  cachedOutline = { outline, contextText, expiresAt: Date.now() + OUTLINE_TTL_MS };
  return cachedOutline;
}

async function pickPaths(question: string, outline: CachedOutline, apiKey: string): Promise<string[]> {
  const openrouter = createOpenRouter({ apiKey, appName: "Loom Stay" });
  const schema = pathsSchema(outline.outline.paths);
  try {
    const { output } = await generateText({
      model: openrouter.chat(MODEL_ID, { plugins: [{ id: "response-healing" }] }),
      output: Output.object({ schema }),
      system: systemPrompt(outline),
      prompt: question,
      temperature: 0,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(STUCK_MODEL_CALL_MS),
    });
    const checked = schema.safeParse(output);
    if (!checked.success) throw new ApiError(502, "bad_model_output");
    return Array.from(new Set(checked.data.paths));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // The free quota is used up: the app stops asking for a while (see ask-policies-client.ts).
    if (APICallError.isInstance(error) && error.statusCode === 429) throw new ApiError(429, "model_limit");
    // Details stay in the server log, never in the response: no model text, no stack.
    console.warn("ask-policies: model call failed", error instanceof Error ? error.name : "unknown");
    throw new ApiError(502, "model_failed");
  }
}

export async function answerFromPolicies(question: string): Promise<PolicyAnswer> {
  const url = process.env.SANITY_CONTEXT_KB_URL;
  const token = process.env.SANITY_CONTEXT_VIEWER_TOKEN;
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!url || !token || !apiKey) throw new ApiError(503, "unavailable");

  const call = makeToolCall(url.trim(), token.trim());
  const outline = await inStage("outline", readOutline(call));
  const paths = await pickPaths(question, outline, apiKey);
  // One read per entry so each text is tied to its own path.
  const entries = await inStage(
    "read",
    Promise.all(paths.map(async (path) => toPolicyEntry(path, await call("knowledge_base_read", { paths: [path] })))),
  );
  return { entries, knowledgeBase: outline.outline.kbTitle };
}
