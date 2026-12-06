import { quoteBodySchema } from "@/features/booking/schemas";
import { bookingService } from "@/features/booking/server/booking-service";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 40;

// POST { stayId, checkIn, checkOut, guests } -> price breakdown and availability. Stores nothing.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "booking-quote", REQUESTS_PER_MINUTE);
    const body = quoteBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json(await bookingService.quote(userId, body.data));
  } catch (error) {
    return errorResponse(error);
  }
}
