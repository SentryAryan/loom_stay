import { bookingStore } from "@/features/booking/server/booking-store";
import { enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 30;

// GET -> the signed-in guest's own bookings. The user id comes only from the verified token.
export async function GET(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "bookings-read", REQUESTS_PER_MINUTE);
    return Response.json({ bookings: await bookingStore.listBookings(userId) });
  } catch (error) {
    return errorResponse(error);
  }
}
