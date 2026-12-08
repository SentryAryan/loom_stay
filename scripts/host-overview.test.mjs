// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-overview.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { computeOverview, nightsInMonth } from "../src/features/host/host-overview.ts";

const booking = (checkIn, checkOut, amountMinor, currency = "INR") => ({
  id: `${checkIn}`,
  propertyId: "property-a",
  checkIn,
  checkOut,
  nights: 0,
  guests: 2,
  amountMinor,
  currency,
  guestFirstName: null,
});

test("nights are counted only inside the month", () => {
  assert.equal(nightsInMonth({ checkIn: "2026-12-10", checkOut: "2026-12-13" }, "2026-12"), 3);
  assert.equal(nightsInMonth({ checkIn: "2026-11-29", checkOut: "2026-12-02" }, "2026-12"), 1);
  assert.equal(nightsInMonth({ checkIn: "2026-12-30", checkOut: "2027-01-03" }, "2026-12"), 2);
  assert.equal(nightsInMonth({ checkIn: "2026-10-01", checkOut: "2026-10-05" }, "2026-12"), 0);
});

test("overview counts upcoming bookings, nights this month and the amount of bookings checking in this month", () => {
  const bookings = [
    booking("2026-12-10", "2026-12-13", 30000), // upcoming, 3 nights, this month
    booking("2026-12-01", "2026-12-04", 20000), // past, 3 nights, this month
    booking("2026-12-08", "2026-12-09", 5000), // checks out tomorrow: still upcoming
    booking("2026-11-29", "2026-12-02", 7000), // 1 night in December, amount belongs to November
    booking("2027-01-05", "2027-01-08", 9000), // upcoming, nothing this month
  ];
  assert.deepEqual(computeOverview(bookings, "2026-12-08"), {
    upcoming: 3,
    nightsThisMonth: 3 + 3 + 1 + 1,
    amountThisMonth: [{ currency: "INR", amountMinor: 30000 + 20000 + 5000 }],
  });
});

test("amounts stay separate per currency and an empty list is all zeros", () => {
  const result = computeOverview([booking("2026-12-10", "2026-12-12", 100, "USD"), booking("2026-12-11", "2026-12-12", 200, "INR")], "2026-12-08");
  assert.deepEqual(result.amountThisMonth, [{ currency: "INR", amountMinor: 200 }, { currency: "USD", amountMinor: 100 }]);
  assert.deepEqual(computeOverview([], "2026-12-08"), { upcoming: 0, nightsThisMonth: 0, amountThisMonth: [] });
});
