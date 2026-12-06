import { checkoutBodySchema, idempotencyKeySchema } from "@/features/booking/schemas";
import { bookingService } from "@/features/booking/server/booking-service";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 10;

// POST { stayId, checkIn, checkOut, guests } with an Idempotency-Key header -> holds the nights for
// 15 minutes and creates the payment order. The amount is the server's own; the body has no price.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "booking-checkout", REQUESTS_PER_MINUTE);
    const key = idempotencyKeySchema.safeParse(request.headers.get("idempotency-key"));
    const body = checkoutBodySchema.safeParse(await request.json().catch(() => null));
    if (!key.success || !body.success) throw new ApiError(400, "bad_request");
    return Response.json(await bookingService.checkout(userId, body.data, key.data));
  } catch (error) {
    return errorResponse(error);
  }
}
