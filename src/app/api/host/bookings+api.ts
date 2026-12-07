import { hostBookingsQuerySchema } from "@/features/host/server/host-rules";
import { listOwnedBookings } from "@/features/host/server/host-server";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 30;

// GET ?propertyId&limit -> bookings for the stays the caller's active organization owns. Needs
// org:bookings:read; guest first names also need org:guests:read. A property the organization does
// not own answers 404, like one that does not exist.
export async function GET(request: Request): Promise<Response> {
  try {
    const { userId, orgId, permissions } = await requireHostSession(request, "org:bookings:read");
    enforceRateLimit(userId, "host-bookings", REQUESTS_PER_MINUTE);
    const query = hostBookingsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new ApiError(400, "bad_request");
    const bookings = await listOwnedBookings(orgId, query.data.propertyId, query.data.limit, permissions.has("org:guests:read"));
    return Response.json({ bookings });
  } catch (error) {
    return errorResponse(error);
  }
}
