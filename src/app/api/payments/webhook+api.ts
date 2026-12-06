import { bookingService } from "@/features/booking/server/booking-service";
import { ApiError, errorResponse } from "@/features/stays/server/api-guard";

const MAX_BODY_BYTES = 256 * 1024;

// Reads the body without ever holding more than the cap: the header is not trusted, the bytes are counted.
async function readBodyCapped(request: Request): Promise<string> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new ApiError(400, "bad_request");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "bad_request");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ApiError(400, "bad_request");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

// Razorpay -> us. No Clerk session (Razorpay has none): the X-Razorpay-Signature over the raw body is
// the proof. A valid event gets a 200; anything unverifiable gets a 400 and does nothing.
export async function POST(request: Request): Promise<Response> {
  try {
    const signature = request.headers.get("x-razorpay-signature") ?? "";
    const eventId = request.headers.get("x-razorpay-event-id") ?? "";
    if (!signature || !eventId || eventId.length > 100) throw new ApiError(400, "bad_request");
    const raw = await readBodyCapped(request);
    return Response.json(await bookingService.webhook(raw, signature, eventId));
  } catch (error) {
    return errorResponse(error);
  }
}
