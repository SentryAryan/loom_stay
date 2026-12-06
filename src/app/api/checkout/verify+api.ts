import { verifyBodySchema } from "@/features/booking/schemas";
import { bookingService } from "@/features/booking/server/booking-service";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 20;

// POST { orderId, paymentId, signature } -> the booking, once the provider confirms the payment.
export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "booking-verify", REQUESTS_PER_MINUTE);
    const body = verifyBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json({ booking: await bookingService.verify(userId, body.data) });
  } catch (error) {
    return errorResponse(error);
  }
}
