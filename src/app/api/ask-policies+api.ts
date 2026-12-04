import { z } from "zod";

import { answerFromPolicies } from "@/features/ask-stay/server/ask-policies-server";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 10;

const requestBodySchema = z.object({ question: z.string().trim().min(1).max(300) }).strict();

// POST { question } -> the Knowledge Base entries that answer it (empty when none does). The Clerk
// session is checked before anything else; every error is a short code, never model text, entry
// text from a failed call, or a stack trace.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "ask-policies", REQUESTS_PER_MINUTE);
    const body = requestBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json(await answerFromPolicies(body.data.question));
  } catch (error) {
    return errorResponse(error);
  }
}
