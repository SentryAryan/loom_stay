// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-blocked-dates.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  blocksForStay,
  conflictMessage,
  describeBlockSubmit,
  formatBlockRange,
  nightSet,
  nightsCount,
  nightsLabel,
  selectionSummary,
} from "../src/features/host/blocked-dates-model.ts";

test("nightSet covers each night of a range and leaves the check-out day free", () => {
  const set = nightSet([{ checkIn: "2026-12-14", checkOut: "2026-12-17" }]);
  assert.deepEqual([...set].sort(), ["2026-12-14", "2026-12-15", "2026-12-16"]);
  assert.equal(set.has("2026-12-17"), false);
});

test("nightsCount and selectionSummary only count a finished range", () => {
  assert.equal(nightsCount({ checkIn: "2026-12-29", checkOut: "2026-12-31" }), 2);
  assert.equal(nightsCount({ checkIn: "2026-12-29", checkOut: null }), 0);
  assert.deepEqual(selectionSummary({ checkIn: "2026-12-29", checkOut: "2026-12-31" }), {
    range: "Dec 29 – Dec 31",
    nights: 2,
  });
  assert.equal(selectionSummary({ checkIn: "2026-12-29", checkOut: null }), null);
});

test("formatBlockRange shows both ends; nightsLabel handles one and many", () => {
  assert.equal(formatBlockRange("2026-12-29", "2026-12-31"), "Dec 29 – Dec 31");
  assert.equal(nightsLabel(1), "1 night");
  assert.equal(nightsLabel(3), "3 nights");
});

test("conflictMessage names the first conflicting range and its kind", () => {
  assert.match(conflictMessage([{ checkIn: "2026-12-22", checkOut: "2026-12-24", kind: "booking" }]), /Dec 22 – Dec 24 has a booking/);
  assert.match(conflictMessage([{ checkIn: "2027-01-06", checkOut: "2027-01-09", kind: "block" }]), /another block/);
  assert.match(conflictMessage([]), /already taken/);
});

test("describeBlockSubmit separates a conflict from a plain failure", () => {
  const conflict = describeBlockSubmit("dates_unavailable", [{ checkIn: "2026-12-22", checkOut: "2026-12-24", kind: "booking" }]);
  assert.equal(conflict.kind, "conflict");
  assert.match(conflict.message, /Dec 22 – Dec 24/);

  const past = describeBlockSubmit("in_the_past");
  assert.equal(past.kind, "other");
  assert.match(past.message, /today at the earliest/);
});

test("blocksForStay keeps only the bookings for the given stay", () => {
  const bookings = [
    { propertyId: "property-a", checkIn: "2026-12-20", checkOut: "2026-12-22" },
    { propertyId: "property-b", checkIn: "2026-12-25", checkOut: "2026-12-28" },
  ];
  assert.deepEqual(blocksForStay(bookings, "property-a"), [{ checkIn: "2026-12-20", checkOut: "2026-12-22" }]);
});
