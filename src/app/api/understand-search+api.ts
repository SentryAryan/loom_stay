import { requestBodySchema } from "@/features/stays/search-understanding-schema";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";
import { understandSentence } from "@/features/stays/server/understand-search-server";

const REQUESTS_PER_MINUTE = 10;

// POST { sentence } -> the filters a model read from it. The Clerk session is checked before
// anything else; every error is a short code, never model text or a stack trace.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "understand", REQUESTS_PER_MINUTE);
    const body = requestBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json(await understandSentence(body.data.sentence));
  } catch (error) {
    return errorResponse(error);
  }
}
