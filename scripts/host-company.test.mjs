// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-company.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildHostDocument, companyRequestSchema, hostDocumentId, resolveHostName } from "../src/features/host/server/host-company-rules.ts";
import { CompanyHostError, createCompanyWithHost } from "../src/features/host/server/host-company-server.ts";

function fakeDeps(overrides = {}) {
  const calls = { orgs: [], mutations: [], admin: [] };
  const deps = {
    assertWritable: () => {},
    createOrganization: async (name, createdBy) => {
      calls.orgs.push({ name, createdBy });
      return { id: "org_abc123" };
    },
    isOrganizationAdmin: async (orgId, userId) => {
      calls.admin.push({ orgId, userId });
      return true;
    },
    writer: { mutate: async (mutations) => void calls.mutations.push(mutations) },
    ...overrides,
  };
  return { deps, calls };
}

test("the request is strict and names are 2 to 60 characters, trimmed", () => {
  assert.deepEqual(companyRequestSchema.parse({ companyName: "  Acme Stays  " }), { companyName: "Acme Stays" });
  assert.equal(companyRequestSchema.safeParse({ companyName: "A" }).success, false);
  assert.equal(companyRequestSchema.safeParse({ companyName: "x".repeat(61) }).success, false);
  assert.equal(companyRequestSchema.safeParse({ companyName: "Acme", hostName: "B" }).success, false);
  assert.equal(companyRequestSchema.safeParse({ companyName: "Acme", createdBy: "user_other" }).success, false);
  assert.equal(companyRequestSchema.safeParse({ companyName: "Acme", organizationId: "not-an-org" }).success, false);
});

test("the host name defaults to the company name", () => {
  assert.equal(resolveHostName({ companyName: "Acme" }), "Acme");
  assert.equal(resolveHostName({ companyName: "Acme", hostName: "Ana" }), "Ana");
});

test("the host document id comes from the organization id and has no dots", () => {
  assert.equal(hostDocumentId("org_abc123"), "host-org_abc123");
  assert.equal(hostDocumentId("org_abc123").includes("."), false);
});

test("the host document carries no response rate or time, and links the organization", () => {
  const doc = buildHostDocument("org_abc123", "Ana");
  assert.deepEqual(doc, { _id: "host-org_abc123", _type: "host", name: "Ana", superhost: false, clerkOrgId: "org_abc123" });
  assert.equal("responseRate" in doc, false);
  assert.equal("responseTime" in doc, false);
});

test("creating a company creates the organization for the verified user, then the host with createIfNotExists", async () => {
  const { deps, calls } = fakeDeps();
  const result = await createCompanyWithHost("user_1", { companyName: "Acme", hostName: "Ana" }, deps);
  assert.deepEqual(result, { organizationId: "org_abc123", hostId: "host-org_abc123" });
  assert.deepEqual(calls.orgs, [{ name: "Acme", createdBy: "user_1" }]);
  assert.equal(calls.mutations.length, 1);
  assert.deepEqual(Object.keys(calls.mutations[0][0]), ["createIfNotExists"]);
  assert.equal(calls.mutations[0][0].createIfNotExists.name, "Ana");
});

test("a missing write token stops everything before an organization is created", async () => {
  const { deps, calls } = fakeDeps({
    assertWritable: () => {
      throw Object.assign(new Error("write_not_configured"), { status: 503 });
    },
  });
  await assert.rejects(() => createCompanyWithHost("user_1", { companyName: "Acme" }, deps), (error) => error.status === 503);
  assert.equal(calls.orgs.length, 0);
});

test("a host write failure after the organization exists reports the organization id", async () => {
  const { deps } = fakeDeps({
    writer: {
      mutate: async () => {
        throw new Error("down");
      },
    },
  });
  await assert.rejects(
    () => createCompanyWithHost("user_1", { companyName: "Acme" }, deps),
    (error) => error instanceof CompanyHostError && error.status === 502 && error.message === "company_failed" && error.organizationId === "org_abc123",
  );
});

test("a retry with the organization id creates only the host, and only for that organization's admin", async () => {
  const { deps, calls } = fakeDeps();
  await createCompanyWithHost("user_1", { companyName: "Acme", organizationId: "org_abc123" }, deps);
  assert.equal(calls.orgs.length, 0);
  assert.deepEqual(calls.admin, [{ orgId: "org_abc123", userId: "user_1" }]);
  assert.equal(calls.mutations.length, 1);

  const other = fakeDeps({ isOrganizationAdmin: async () => false });
  await assert.rejects(
    () => createCompanyWithHost("user_2", { companyName: "Acme", organizationId: "org_abc123" }, other.deps),
    (error) => error.status === 403,
  );
  assert.equal(other.calls.mutations.length, 0);
});
