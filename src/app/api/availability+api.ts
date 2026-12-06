import { availabilityQuerySchema } from "@/features/booking/schemas";
import { bookingService } from "@/features/booking/server/booking-service";
import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 60;

// GET ?stayId&from&to -> occupied ranges for the calendar.
export async function GET(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "booking-availability", REQUESTS_PER_MINUTE);
    const url = new URL(request.url);
    const query = availabilityQuerySchema.safeParse({
      stayId: url.searchParams.get("stayId"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });
    if (!query.success) throw new ApiError(400, "bad_request");
    return Response.json(await bookingService.availability(userId, query.data.stayId, query.data.from, query.data.to));
  } catch (error) {
    return errorResponse(error);
  }
}
