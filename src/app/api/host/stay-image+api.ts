import { canEditStays, checkImageUpload, IMAGE_EXTENSION, MAX_IMAGE_BYTES, STAY_ID } from "@/features/host/server/host-stay-rules";
import { uploadStayImage } from "@/features/host/server/host-stay-server";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const UPLOADS_PER_MINUTE = 20;

// POST ?stayId=<optional> with the raw image bytes as the body and its Content-Type -> uploads one
// photo to Sanity and answers { assetId, url }; the app then sends the assetId (with alt text) in the
// stay's `images`. JPEG, PNG or WebP up to 10 MB; the real format is read from the bytes. With a
// stayId, the stay must be the caller's company's and holds at most 24 photos. Admins and managers only.
export async function POST(request: Request): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-stay-image", UPLOADS_PER_MINUTE);

    const stayId = new URL(request.url).searchParams.get("stayId");
    if (stayId !== null && !STAY_ID.test(stayId)) throw new ApiError(400, "invalid_request");

    // Refuse by the declared size before reading the body, then again by the real size.
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) throw new ApiError(413, "image_too_large");
    const bytes = new Uint8Array(await request.arrayBuffer());
    const type = checkImageUpload({ contentType: request.headers.get("content-type"), bytes });

    const result = await uploadStayImage(orgId, { stayId, bytes, contentType: type, filename: `stay-photo.${IMAGE_EXTENSION[type]}` });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
