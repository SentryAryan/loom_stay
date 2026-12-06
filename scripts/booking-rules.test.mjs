// node --import ./scripts/register-ts-resolver.mjs --test scripts/booking-rules.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MAX_ADVANCE_DAYS,
  MAX_NIGHTS,
  computePrice,
  listNights,
  nightsBetween,
  parseIsoDate,
  rangesOverlap,
  validateStay,
} from "../src/features/booking/rules.ts";

const TODAY = "2026-12-06";
const stay = { minNights: 2, maxGuests: 4 };
const request = (over = {}) => ({ checkIn: "2026-12-10", checkOut: "2026-12-13", guests: 2, ...over });

test("parseIsoDate accepts real calendar dates only", () => {
  assert.equal(typeof parseIsoDate("2026-12-10"), "number");
  for (const bad of ["2026-02-30", "2026-13-01", "2026-1-5", "10-12-2026", "", "2026-12-10T00:00", " 2026-12-10", null, 5]) {
    assert.equal(parseIsoDate(bad), null, String(bad));
  }
  assert.equal(parseIsoDate("2028-02-29") !== null, true, "leap day");
});

test("nightsBetween counts nights, check-out day excluded", () => {
  assert.equal(nightsBetween("2026-12-10", "2026-12-13"), 3);
  assert.equal(nightsBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(nightsBetween("2026-12-13", "2026-12-10"), -3);
});

test("listNights lists each slept night and never the check-out day", () => {
  assert.deepEqual(listNights("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});

test("back-to-back stays do not overlap, shared nights do", () => {
  assert.equal(rangesOverlap(["2026-12-10", "2026-12-13"], ["2026-12-13", "2026-12-15"]), false);
  assert.equal(rangesOverlap(["2026-12-10", "2026-12-13"], ["2026-12-12", "2026-12-15"]), true);
  assert.equal(rangesOverlap(["2026-12-10", "2026-12-13"], ["2026-12-10", "2026-12-13"]), true);
  assert.equal(rangesOverlap(["2026-12-10", "2026-12-20"], ["2026-12-12", "2026-12-14"]), true);
});

test("a valid request returns its night count", () => {
  assert.deepEqual(validateStay(request(), stay, TODAY), { ok: true, nights: 3 });
});

test("validateStay names the first broken rule", () => {
  const cases = [
    [request({ checkIn: "nope" }), "invalid_dates"],
    [request({ checkOut: "2026-12-10" }), "invalid_dates"],
    [request({ checkOut: "2026-12-09" }), "invalid_dates"],
    [request({ checkIn: "2026-12-05", checkOut: "2026-12-08" }), "in_the_past"],
    [request({ checkOut: "2026-12-11" }), "below_min_nights"],
    [request({ guests: 0 }), "invalid_guests"],
    [request({ guests: 1.5 }), "invalid_guests"],
    [request({ guests: 5 }), "too_many_guests"],
    [request({ checkOut: "2027-01-20" }), "above_max_nights"],
    [request({ checkIn: "2028-01-01", checkOut: "2028-01-04" }), "too_far_ahead"],
  ];
  for (const [input, code] of cases) assert.deepEqual(validateStay(input, stay, TODAY), { ok: false, code }, code);
});

test("today is bookable, the limits are inclusive", () => {
  assert.equal(validateStay(request({ checkIn: TODAY, checkOut: "2026-12-09" }), stay, TODAY).ok, true);
  assert.equal(MAX_NIGHTS, 30);
  assert.equal(validateStay(request({ checkIn: "2026-12-10", checkOut: "2027-01-09" }), stay, TODAY).ok, true);
  assert.equal(MAX_ADVANCE_DAYS, 365);
});

test("computePrice works in integer minor units and adds up", () => {
  const price = computePrice({ nightlyPrice: 129, cleaningFee: 45, nights: 3 });
  assert.deepEqual(price, { nights: 3, nightlyMinor: 12900, subtotalMinor: 38700, cleaningMinor: 4500, totalMinor: 43200 });
});

test("computePrice has no float drift and treats a missing cleaning fee as zero", () => {
  assert.equal(computePrice({ nightlyPrice: 99.99, cleaningFee: undefined, nights: 3 }).totalMinor, 29997);
  assert.equal(computePrice({ nightlyPrice: 0.1, cleaningFee: 0.2, nights: 3 }).totalMinor, 50);
});

test("computePrice refuses nonsense instead of charging it", () => {
  for (const bad of [{ nightlyPrice: -5 }, { nightlyPrice: NaN }, { nightlyPrice: 100, cleaningFee: -1 }, { nightlyPrice: 100, nights: 0 }, { nightlyPrice: 100, nights: 2.5 }]) {
    assert.throws(() => computePrice({ cleaningFee: 0, nights: 2, ...bad }), /invalid_price_input/);
  }
});
