// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-rules.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  firstNameOf,
  hostBookingsQuerySchema,
  propertyIdsToQuery,
  requireSafePropertyIds,
  toHostBooking,
} from "../src/features/host/server/host-rules.ts";

const OWNED = ["property-a", "property-b"];

test("no property filter asks for every owned stay", () => {
  assert.deepEqual(propertyIdsToQuery(OWNED, undefined), OWNED);
});

test("an owned property narrows the query to that one stay", () => {
  assert.deepEqual(propertyIdsToQuery(OWNED, "property-b"), ["property-b"]);
});

test("a property the organization does not own is answered like a missing one", () => {
  assert.throws(
    () => propertyIdsToQuery(OWNED, "property-other"),
    (error) => error.status === 404 && error.message === "not_found",
  );
});

test("an organization with no stays gets nothing and cannot widen the query", () => {
  assert.deepEqual(propertyIdsToQuery([], undefined), []);
  assert.throws(() => propertyIdsToQuery([], "property-a"), (error) => error.status === 404);
});

test("the query schema defaults the page size and rejects anything extra or out of range", () => {
  assert.equal(hostBookingsQuerySchema.parse({}).limit, 50);
  assert.equal(hostBookingsQuerySchema.parse({ limit: "20" }).limit, 20);
  assert.equal(hostBookingsQuerySchema.safeParse({ limit: "500" }).success, false);
  assert.equal(hostBookingsQuerySchema.safeParse({ propertyId: "x; drop" }).success, false);
  assert.equal(hostBookingsQuerySchema.safeParse({ orgId: "org_other" }).success, false);
});

const row = {
  id: "b1",
  property_id: "property-a",
  user_id: "user_9",
  check_in: "2026-12-20",
  check_out: "2026-12-23",
  guests: 2,
  amount_minor: 4500000,
  currency: "INR",
  provider_payment_id: "pay_secret",
  provider_order_id: "order_secret",
};

test("a host booking never carries ids, emails or payment ids", () => {
  const shaped = toHostBooking(row, "Asha", true);
  assert.deepEqual(Object.keys(shaped).sort(), ["amountMinor", "checkIn", "checkOut", "currency", "guestFirstName", "guests", "id", "nights", "propertyId"]);
  assert.equal(shaped.nights, 3);
  assert.equal(shaped.guestFirstName, "Asha");
  assert.equal(JSON.stringify(shaped).includes("secret"), false);
  assert.equal(JSON.stringify(shaped).includes("user_9"), false);
});

test("the guest name is hidden without permission or when the account is gone", () => {
  assert.equal(toHostBooking(row, "Asha", false).guestFirstName, null);
  assert.equal(toHostBooking({ ...row, user_id: null }, "Asha", true).guestFirstName, null);
});

test("first name keeps only the first word and tolerates empty names", () => {
  assert.equal(firstNameOf("Asha Rao"), "Asha");
  assert.equal(firstNameOf("  "), null);
  assert.equal(firstNameOf(null), null);
  assert.equal(firstNameOf(undefined), null);
});

test("property ids that are not plain Sanity ids stop the request instead of being dropped", () => {
  assert.deepEqual(requireSafePropertyIds(["property-a", "property_b-1"]), ["property-a", "property_b-1"]);
  assert.throws(() => requireSafePropertyIds(["property-a", "property.dotted"]), (error) => error.status === 502);
  assert.throws(() => requireSafePropertyIds(['property-a"),or=(id.neq.x']), (error) => error.status === 502);
  assert.throws(() => requireSafePropertyIds([""]), (error) => error.status === 502);
  assert.deepEqual(requireSafePropertyIds([]), []);
});
