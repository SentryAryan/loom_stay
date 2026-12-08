import { companyRequestSchema } from "@/features/host/server/host-company-rules";
import { CompanyHostError, createCompanyWithHost } from "@/features/host/server/host-company-server";
import { ApiError, enforceRateLimit, errorResponse, requireSession } from "@/features/stays/server/api-guard";

const COMPANIES_PER_HOUR = 5;
const HOUR_MS = 3_600_000;

// POST { companyName, hostName?, organizationId? } -> creates the Clerk organization (the verified user
// is its creator and admin) and its public Sanity host. Needs a session but no organization yet. A
// failure after the organization exists answers company_failed with its id so the app can finish the
// host without creating a second company.
export async function POST(request: Request): Promise<Response> {
  try {
    const { userId } = await requireSession(request);
    enforceRateLimit(userId, "host-company", COMPANIES_PER_HOUR, HOUR_MS);

    const body = companyRequestSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "invalid_request");

    return Response.json(await createCompanyWithHost(userId, body.data));
  } catch (error) {
    if (error instanceof CompanyHostError) {
      return Response.json({ error: error.message, organizationId: error.organizationId }, { status: error.status });
    }
    return errorResponse(error);
  }
}
