// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-invite.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { INVITE_REDIRECT_URL, canInvite, inviteConflictCode, inviteRequestSchema } from "../src/features/host/server/host-invite-rules.ts";
import { readInviteLink } from "../src/features/host/invite-link.ts";

test("only an admin can invite", () => {
  assert.equal(canInvite("org:admin"), true);
  assert.equal(canInvite("org:manager"), false);
  assert.equal(canInvite("org:member"), false);
});

test("the invitation email opens the app's accept screen", () => {
  assert.equal(INVITE_REDIRECT_URL, "https://loom-stay.expo.app/accept-invite");
});

test("the invite body is trimmed, lower-cased and strict", () => {
  const ok = inviteRequestSchema.parse({ emailAddress: "  Person@Example.COM ", role: "org:manager" });
  assert.equal(ok.emailAddress, "person@example.com");
  assert.equal(inviteRequestSchema.safeParse({ emailAddress: "a@b.co", role: "org:owner" }).success, false);
  assert.equal(inviteRequestSchema.safeParse({ emailAddress: "not-an-email", role: "org:member" }).success, false);
  assert.equal(inviteRequestSchema.safeParse({ emailAddress: "a@b.co", role: "org:member", organizationId: "org_x" }).success, false);
});

test("Clerk's duplicate codes map to short conflict codes", () => {
  assert.equal(inviteConflictCode("duplicate_record"), "already_invited");
  assert.equal(inviteConflictCode("already_a_member_in_organization"), "already_member");
  assert.equal(inviteConflictCode("something_else"), null);
  assert.equal(inviteConflictCode(undefined), null);
});

test("reads the ticket and status from the invitation link", () => {
  assert.deepEqual(readInviteLink({ __clerk_ticket: "abc", __clerk_status: "sign_up" }), { ticket: "abc", kind: "sign_up" });
  assert.deepEqual(readInviteLink({ __clerk_ticket: ["abc", "def"] }), { ticket: "abc", kind: "sign_in" });
  assert.deepEqual(readInviteLink({ __clerk_ticket: "abc", __clerk_status: "complete" }), { ticket: "abc", kind: "complete" });
  assert.equal(readInviteLink({ __clerk_status: "sign_in" }), null);
  assert.equal(readInviteLink({ __clerk_ticket: "   " }), null);
});
