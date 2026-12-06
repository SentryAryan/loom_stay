import { bookingIdSchema } from "@/features/booking/schemas";
import { bookingStore } from "@/features/booking/server/booking-store";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 60;

// GET -> one booking, only if it is the signed-in guest's. Someone else's id looks like a missing one.
export async function GET(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "bookings-read", REQUESTS_PER_MINUTE);
    const bookingId = bookingIdSchema.safeParse(id);
    if (!bookingId.success) throw new ApiError(400, "bad_request");
    const booking = await bookingStore.getBooking(bookingId.data);
    if (!booking || booking.userId !== userId) throw new ApiError(404, "stay_not_found");
    const { userId: _owner, ...summary } = booking;
    return Response.json({ booking: summary });
  } catch (error) {
    return errorResponse(error);
  }
}
