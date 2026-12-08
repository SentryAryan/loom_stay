// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-format.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  hostErrorMessage,
  bookingGuestLine,
  canManageTeam,
  formatHostAmount,
  formatStayRange,
  initialsOf,
  isUpcomingBooking,
  roleLabel,
} from "../src/features/host/host-format.ts";

test("a stay inside one month shows the day only once for the check-out", () => {
  assert.equal(formatStayRange("2026-12-20", "2026-12-23"), "Dec 20 – 23");
});

test("a stay across months names both months", () => {
  assert.equal(formatStayRange("2026-12-30", "2027-01-02"), "Dec 30 – Jan 2");
});

test("a malformed date is shown as it came instead of crashing", () => {
  assert.equal(formatStayRange("soon", "later"), "soon – later");
});

test("amounts drop the zero decimals and keep real ones", () => {
  assert.match(formatHostAmount(5400000, "INR"), /^₹\s?54,000$/);
  assert.match(formatHostAmount(5400050, "INR"), /^₹\s?54,000\.50$/);
  assert.match(formatHostAmount(24000, "USD"), /^\$240$/);
});

test("the guest line says when the name is hidden and pluralises guests and nights", () => {
  assert.equal(bookingGuestLine({ guestFirstName: "Asha", guests: 2, nights: 3 }), "Asha · 2 guests · 3 nights");
  assert.equal(bookingGuestLine({ guestFirstName: null, guests: 1, nights: 1 }), "Guest name hidden · 1 guest · 1 night");
});

test("a booking is upcoming until its check-out day has passed", () => {
  assert.equal(isUpcomingBooking({ checkOut: "2026-12-23" }, "2026-12-23"), true);
  assert.equal(isUpcomingBooking({ checkOut: "2026-12-22" }, "2026-12-23"), false);
});

test("only an admin manages the team", () => {
  assert.equal(canManageTeam("org:admin"), true);
  assert.equal(canManageTeam("org:manager"), false);
  assert.equal(canManageTeam("org:member"), false);
  assert.equal(canManageTeam(null), false);
  assert.equal(canManageTeam(undefined), false);
});

test("role labels are plain words and unknown roles fall back to Member", () => {
  assert.equal(roleLabel("org:admin"), "Admin");
  assert.equal(roleLabel("org:manager"), "Manager");
  assert.equal(roleLabel("org:member"), "Member");
  assert.equal(roleLabel("org:whatever"), "Member");
});

test("initials use at most two words", () => {
  assert.equal(initialsOf("Joanna Smith"), "JS");
  assert.equal(initialsOf("Lakeside"), "L");
  assert.equal(initialsOf("  "), "?");
  assert.equal(initialsOf("a b c"), "AB");
});

test("failed host calls get fixed, friendly messages", () => {
  assert.match(hostErrorMessage("forbidden"), /role/);
  assert.match(hostErrorMessage("network"), /connection/);
  assert.equal(hostErrorMessage("anything <script>"), "We couldn't load this. Try again.");
});
