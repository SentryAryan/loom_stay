// node --import ./scripts/register-ts-resolver.mjs --test scripts/account-helpers.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  describeSession,
  initialsFor,
  isDeleteConfirmed,
  readLocation,
  validateProfileForm,
} from "../src/features/account/profile-helpers.ts";
import { deleteRequestSchema, isRecentSession } from "../src/features/account/server/delete-account-rules.ts";

test("initials use first and last name, else the email letter", () => {
  assert.equal(initialsFor("joanna", "smith", null), "JS");
  assert.equal(initialsFor("Joanna", null, "a@b.co"), "J");
  assert.equal(initialsFor(null, null, "zed@b.co"), "Z");
  assert.equal(initialsFor(null, null, null), "?");
});

test("location reads only a non-empty string and is capped", () => {
  assert.equal(readLocation({ location: "  Pune, IN " }), "Pune, IN");
  assert.equal(readLocation({ location: "   " }), null);
  assert.equal(readLocation({ location: 5 }), null);
  assert.equal(readLocation(null), null);
  assert.equal(readLocation({ location: "x".repeat(100) })?.length, 60);
});

test("form validation flags over-long fields only", () => {
  assert.deepEqual(validateProfileForm({ firstName: "A", lastName: "B", location: "C" }), {});
  assert.ok(validateProfileForm({ firstName: "a".repeat(51), lastName: "", location: "" }).firstName);
  assert.ok(validateProfileForm({ firstName: "", lastName: "", location: "x".repeat(61) }).location);
});

test("delete needs the exact word", () => {
  assert.equal(isDeleteConfirmed(" DELETE "), true);
  assert.equal(isDeleteConfirmed("delete"), false);
});

test("session description skips missing parts", () => {
  assert.deepEqual(describeSession({ browserName: "Chrome", city: "Pune", country: "India" }), {
    device: "Chrome",
    place: "Pune, India",
  });
  assert.deepEqual(describeSession({ isMobile: true }), { device: "Mobile device", place: null });
});

test("delete request schema is strict", () => {
  assert.ok(deleteRequestSchema.safeParse({ confirm: "DELETE" }).success);
  assert.ok(deleteRequestSchema.safeParse({ confirm: "DELETE", password: "pw" }).success);
  assert.ok(!deleteRequestSchema.safeParse({ confirm: "delete" }).success);
  assert.ok(!deleteRequestSchema.safeParse({ confirm: "DELETE", userId: "user_1" }).success);
  assert.ok(!deleteRequestSchema.safeParse({}).success);
});

test("only a session started in the last 10 minutes counts as recent", () => {
  const now = 1_000_000_000;
  assert.equal(isRecentSession(now - 5 * 60_000, now), true);
  assert.equal(isRecentSession(now - 11 * 60_000, now), false);
  assert.equal(isRecentSession(now + 60_000, now), true);
});

test("delete proof: password accounts type it, Google accounts use a recent sign-in", async () => {
  const { chooseDeleteProof } = await import("../src/features/account/server/delete-account-rules.ts");
  assert.equal(chooseDeleteProof({ passwordEnabled: true, hasExternalAccount: false, password: "pw" }), "password");
  assert.equal(chooseDeleteProof({ passwordEnabled: true, hasExternalAccount: false }), "password_required");
  assert.equal(chooseDeleteProof({ passwordEnabled: true, hasExternalAccount: true }), "recent_session");
  assert.equal(chooseDeleteProof({ passwordEnabled: false, hasExternalAccount: true }), "recent_session");
  assert.equal(chooseDeleteProof({ passwordEnabled: false, hasExternalAccount: false }), "recent_session");
});
