// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-claims.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { hasPermission, readOrgClaims } from "../src/features/host/server/host-claims.ts";

// Shape of a real v2 session token from the dev instance (org admin, permissions stays/bookings/guests read).
const adminV2 = {
  v: 2,
  sub: "user_1",
  fea: "o:bookings,o:guests,o:stays",
  o: { id: "org_1", rol: "admin", per: "read", fpm: "1,1,1", slg: "co" },
};

test("reads the organization, role and permissions from a v2 token", () => {
  const claims = readOrgClaims(adminV2);
  assert.equal(claims?.orgId, "org_1");
  assert.equal(claims?.role, "org:admin");
  assert.deepEqual([...claims.permissions].sort(), ["org:bookings:read", "org:guests:read", "org:stays:read"]);
});

test("a member token only carries the permissions its bits grant", () => {
  const claims = readOrgClaims({ ...adminV2, o: { ...adminV2.o, rol: "member", fpm: "1,0,1" } });
  assert.equal(claims?.role, "org:member");
  assert.equal(hasPermission(claims, "org:bookings:read"), true);
  assert.equal(hasPermission(claims, "org:guests:read"), false);
  assert.equal(hasPermission(claims, "org:stays:read"), true);
});

test("several actions per feature are read bit by bit", () => {
  const claims = readOrgClaims({ v: 2, fea: "o:stays", o: { id: "org_1", rol: "manager", per: "read,edit", fpm: "2" } });
  assert.deepEqual([...claims.permissions], ["org:stays:edit"]);
});

test("user-scoped features mixed with org features grant nothing, because the mask alignment is unproven", () => {
  const claims = readOrgClaims({ v: 2, fea: "u:chat,o:stays", o: { id: "org_1", rol: "admin", per: "read", fpm: "1" } });
  assert.equal(claims?.orgId, "org_1");
  assert.equal(claims?.permissions.size, 0);
});

test("falls back to the v1 claim names", () => {
  const claims = readOrgClaims({ org_id: "org_2", org_role: "org:manager", org_permissions: ["org:stays:read"] });
  assert.equal(claims?.orgId, "org_2");
  assert.equal(claims?.role, "org:manager");
  assert.equal(hasPermission(claims, "org:stays:read"), true);
});

test("no active organization means no claims", () => {
  assert.equal(readOrgClaims({ sub: "user_1", v: 2 }), null);
  assert.equal(readOrgClaims({ v: 2, o: {} }), null);
  assert.equal(readOrgClaims({ v: 2, o: { id: 5, rol: "admin" } }), null);
  assert.equal(readOrgClaims(null), null);
});

test("garbage in the compact claims grants nothing", () => {
  const claims = readOrgClaims({ v: 2, fea: "o:stays", o: { id: "org_1", rol: "member", per: "read", fpm: "x" } });
  assert.equal(claims?.permissions.size, 0);
  assert.equal(hasPermission(null, "org:stays:read"), false);
});

test("masks must be plain digits and actions past bit 30 are ignored", () => {
  assert.equal(readOrgClaims({ v: 2, fea: "o:stays", o: { id: "org_1", rol: "member", per: "read", fpm: "1abc" } })?.permissions.size, 0);
  const many = Array.from({ length: 33 }, (_, i) => "a" + i).join(",");
  const claims = readOrgClaims({ v: 2, fea: "o:stays", o: { id: "org_1", rol: "member", per: many, fpm: String(2 ** 32 + 1) } });
  assert.equal(claims?.permissions.size, 0);
});

test("a malformed compact claim does not fall back to legacy claims", () => {
  const claims = readOrgClaims({ o: { id: 5 }, org_id: "org_9", org_role: "org:admin", org_permissions: ["org:stays:read"] });
  assert.equal(claims, null);
});
