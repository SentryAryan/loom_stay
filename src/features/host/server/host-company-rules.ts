import { z } from "zod";

// Server only. Pure rules for creating a host company and its Sanity `host` document.

const MIN_NAME = 2;
const MAX_NAME = 60;
const name = z.string().trim().min(MIN_NAME).max(MAX_NAME);

// The creator's id comes from the verified token. `organizationId` is only sent on a retry, after an
// earlier attempt created the organization but not its host; the server then checks the caller is
// that organization's admin before writing anything.
export const companyRequestSchema = z
  .object({
    companyName: name,
    hostName: name.optional(),
    organizationId: z.string().regex(/^org_[A-Za-z0-9]+$/).max(100).optional(),
  })
  .strict();

export type CompanyRequest = z.infer<typeof companyRequestSchema>;

/** What guests see: the host name, or the company name when none was given. */
export function resolveHostName(request: Pick<CompanyRequest, "companyName" | "hostName">): string {
  return request.hostName ?? request.companyName;
}

/** Derived from the organization id (no dots, so it is public and readable anonymously) so a retry can never create a second host. */
export function hostDocumentId(orgId: string): string {
  return `host-${orgId}`;
}

/** The published host document for a new company. No response rate or time: a new host has none. */
export function buildHostDocument(orgId: string, hostName: string): Record<string, unknown> {
  return {
    _id: hostDocumentId(orgId),
    _type: "host",
    name: hostName,
    superhost: false,
    clerkOrgId: orgId,
  };
}
