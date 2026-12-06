// node --import ./scripts/register-ts-resolver.mjs --test scripts/booking-calendar.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { applyTap, blockedNightSet, formatMoney, formatShortDate, isRangeFree, monthGrid, rangeIsComplete } from "../src/features/booking/calendar-model.ts";

const TODAY = "2026-12-06";
const blocked = blockedNightSet([{ checkIn: "2026-12-14", checkOut: "2026-12-16" }]); // nights 14 and 15
const ctx = { today: TODAY, blocked };
const empty = { checkIn: null, checkOut: null };

test("monthGrid lays out whole weeks starting Sunday with blanks around the month", () => {
  const weeks = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(weeks.every((w) => w.length === 7), true);
  assert.deepEqual(weeks[0].slice(0, 2), [null, null]);
  assert.equal(weeks[0][2], "2026-12-01");
  const flat = weeks.flat().filter(Boolean);
  assert.equal(flat.length, 31);
  assert.equal(flat.at(-1), "2026-12-31");
});

test("blockedNightSet and isRangeFree: the check-out day may be a taken night", () => {
  assert.equal(blocked.has("2026-12-14"), true);
  assert.equal(blocked.has("2026-12-16"), false);
  assert.equal(isRangeFree("2026-12-10", "2026-12-14", blocked), true);
  assert.equal(isRangeFree("2026-12-10", "2026-12-15", blocked), false);
  assert.equal(isRangeFree("2026-12-16", "2026-12-18", blocked), true);
});

test("first tap sets the check-in, second tap later sets the check-out", () => {
  const one = applyTap(empty, "2026-12-10", ctx);
  assert.deepEqual(one, { checkIn: "2026-12-10", checkOut: null });
  assert.deepEqual(applyTap(one, "2026-12-12", ctx), { checkIn: "2026-12-10", checkOut: "2026-12-12" });
  assert.equal(rangeIsComplete(applyTap(one, "2026-12-12", ctx)), true);
});

test("tapping a past day or a taken night as check-in does nothing", () => {
  assert.deepEqual(applyTap(empty, "2026-12-05", ctx), empty);
  assert.deepEqual(applyTap(empty, "2026-12-14", ctx), empty);
});

test("a taken day can still be picked as the check-out of a free run", () => {
  const start = { checkIn: "2026-12-12", checkOut: null };
  assert.deepEqual(applyTap(start, "2026-12-14", ctx), { checkIn: "2026-12-12", checkOut: "2026-12-14" });
});

test("a range that would cross a taken night restarts from the tapped day when that day is free", () => {
  const start = { checkIn: "2026-12-12", checkOut: null };
  assert.deepEqual(applyTap(start, "2026-12-17", ctx), { checkIn: "2026-12-17", checkOut: null });
  assert.deepEqual(applyTap(start, "2026-12-15", ctx), start, "taken night cannot restart, keep the selection");
});

test("tapping on or before the check-in restarts the selection", () => {
  const start = { checkIn: "2026-12-12", checkOut: null };
  assert.deepEqual(applyTap(start, "2026-12-12", ctx), { checkIn: "2026-12-12", checkOut: null });
  assert.deepEqual(applyTap(start, "2026-12-09", ctx), { checkIn: "2026-12-09", checkOut: null });
});

test("tapping again after a full range starts a new one", () => {
  const full = { checkIn: "2026-12-10", checkOut: "2026-12-12" };
  assert.deepEqual(applyTap(full, "2026-12-20", ctx), { checkIn: "2026-12-20", checkOut: null });
});

test("a finished but too-short range is stretched by a later tap when minNights is known", () => {
  const short = { checkIn: "2026-12-10", checkOut: "2026-12-11" };
  const withMin = { ...ctx, minNights: 3 };
  assert.deepEqual(applyTap(short, "2026-12-13", withMin), { checkIn: "2026-12-10", checkOut: "2026-12-13" });
  assert.deepEqual(applyTap(short, "2026-12-13", ctx), { checkIn: "2026-12-13", checkOut: null }, "without minNights it restarts");
  const enough = { checkIn: "2026-12-10", checkOut: "2026-12-13" };
  assert.deepEqual(applyTap(enough, "2026-12-20", withMin), { checkIn: "2026-12-20", checkOut: null });
  assert.deepEqual(applyTap({ checkIn: "2026-12-12", checkOut: "2026-12-13" }, "2026-12-17", withMin), { checkIn: "2026-12-17", checkOut: null }, "cannot stretch across a taken night");
});

test("formatShortDate reads the date as is, whatever the device timezone", () => {
  assert.equal(formatShortDate("2026-12-10"), "Dec 10");
  assert.equal(formatShortDate("2027-01-02"), "Jan 2");
});

test("formatMoney shows minor units in the charged currency", () => {
  assert.equal(formatMoney(43200, "USD"), "$432.00");
  assert.match(formatMoney(3672000, "INR"), /₹\s?36,720\.00/);
});
