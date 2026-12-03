import { searchBodySchema } from "@/features/stays/search-request-schema";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";
import { searchStays } from "@/features/stays/server/search-stays-server";

const REQUESTS_PER_MINUTE = 60;

// POST { params } -> { result: stays }. The Clerk session is checked first, the params are
// validated against a strict schema, and the GROQ text is the server's own constant.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "search", REQUESTS_PER_MINUTE);
    const body = searchBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json({ result: await searchStays(body.data.params) });
  } catch (error) {
    return errorResponse(error);
  }
}
