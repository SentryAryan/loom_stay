import { createClerkClient } from "@clerk/backend";

import { ApiError } from "../../stays/server/api-guard";
import { createSanityWriter, requireWriteToken, type SanityWriter } from "../../stays/server/sanity-write";
import { buildHostDocument, hostDocumentId, resolveHostName, type CompanyRequest } from "./host-company-rules";

// Server only. Creating a company creates its Clerk organization and then its public Sanity `host`
// document, with the id derived from the organization id (`host-<orgId>`) and `createIfNotExists`, so
// a retry can never produce a second host. The creator is the verified user, never a request field.

export interface CompanyDeps {
  /** Fails closed (before anything is created) when the Sanity write token is missing. */
  assertWritable(): void;
  createOrganization(name: string, createdBy: string): Promise<{ id: string }>;
  isOrganizationAdmin(orgId: string, userId: string): Promise<boolean>;
  writer: Pick<SanityWriter, "mutate">;
}

/** The organization exists but its host could not be written: the client retries with `organizationId`. */
export class CompanyHostError extends ApiError {
  readonly organizationId: string;

  constructor(organizationId: string) {
    super(502, "company_failed");
    this.organizationId = organizationId;
  }
}

export function clerkCompanyDeps(): CompanyDeps {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  const clerk = createClerkClient({ secretKey });
  return {
    assertWritable: () => void requireWriteToken(),
    async createOrganization(name, createdBy) {
      const organization = await clerk.organizations.createOrganization({ name, createdBy }).catch(() => {
        throw new ApiError(502, "company_failed");
      });
      return { id: organization.id };
    },
    async isOrganizationAdmin(orgId, userId) {
      const { data } = await clerk.organizations
        .getOrganizationMembershipList({ organizationId: orgId, userId: [userId], limit: 1 })
        .catch(() => {
          throw new ApiError(502, "company_failed");
        });
      return data.some((membership) => membership.role === "org:admin");
    },
    writer: createSanityWriter(),
  };
}

export async function createCompanyWithHost(
  userId: string,
  request: CompanyRequest,
  deps: CompanyDeps = clerkCompanyDeps(),
): Promise<{ organizationId: string; hostId: string }> {
  deps.assertWritable();

  let organizationId: string;
  if (request.organizationId) {
    // A retry after the organization was created: only the admin of that organization may finish it,
    // and no second organization is created.
    if (!(await deps.isOrganizationAdmin(request.organizationId, userId))) throw new ApiError(403, "forbidden");
    organizationId = request.organizationId;
  } else {
    organizationId = (await deps.createOrganization(request.companyName, userId)).id;
  }

  try {
    await deps.writer.mutate([{ createIfNotExists: buildHostDocument(organizationId, resolveHostName(request)) }]);
  } catch {
    throw new CompanyHostError(organizationId);
  }
  return { organizationId, hostId: hostDocumentId(organizationId) };
}
