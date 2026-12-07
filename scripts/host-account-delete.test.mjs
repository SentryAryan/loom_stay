// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-account-delete.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { organizationBlocksDeletion } from "../src/features/account/server/delete-account-rules.ts";

test("the only admin of a company that still has a team must hand over first", () => {
  assert.equal(organizationBlocksDeletion({ otherMemberRoles: ["org:member", "org:manager"], hasUpcomingBookings: false }), true);
});

test("another admin in the company means the account can go", () => {
  assert.equal(organizationBlocksDeletion({ otherMemberRoles: ["org:admin", "org:member"], hasUpcomingBookings: true }), false);
});

test("a one-person company can go when none of its stays has a booking ahead", () => {
  assert.equal(organizationBlocksDeletion({ otherMemberRoles: [], hasUpcomingBookings: false }), false);
});

test("a one-person company with a booking ahead blocks deletion", () => {
  assert.equal(organizationBlocksDeletion({ otherMemberRoles: [], hasUpcomingBookings: true }), true);
});
