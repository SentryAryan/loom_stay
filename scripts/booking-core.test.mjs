// node --import ./scripts/register-ts-resolver.mjs --test scripts/booking-core.test.mjs
// Runs the booking rules against in-memory fakes of the database, the payment provider and Sanity.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { ApiError } from "../src/features/stays/server/api-guard.ts";
import { createBookingCore } from "../src/features/booking/server/booking-core.ts";

const NOW = Date.parse("2026-12-06T10:00:00Z");
const PRICING = { nightlyPrice: 100, cleaningFee: 50, minNights: 2, maxGuests: 4 };
const body = { stayId: "property-cabin", checkIn: "2026-12-10", checkOut: "2026-12-13", guests: 2 };
const KEY_A = "3f1c9d2e-8b7a-4c5d-9e0f-1a2b3c4d5e6f";
const KEY_B = "4f1c9d2e-8b7a-4c5d-9e0f-1a2b3c4d5e6f";

// A small stand-in for the SQL functions: same outcomes, same overlap rule.
function fakeStore(clock) {
  const holds = new Map();
  const bookings = new Map();
  const events = [];
  const overlap = (a, b) => a.propertyId === b.propertyId && a.checkIn < b.checkOut && b.checkIn < a.checkOut;
  const live = (h) => !h.consumed && Date.parse(h.expiresAt) > clock.now;
  let seq = 0;
  return {
    holds, bookings, events,
    async blockedRanges(propertyId, from, to, userId) {
      const probe = { propertyId, checkIn: from, checkOut: to };
      const claims = [...bookings.values(), ...[...holds.values()].filter((h) => live(h) && h.userId !== userId)];
      return claims.filter((c) => overlap(c, probe)).map((c) => ({ checkIn: c.checkIn, checkOut: c.checkOut }));
    },
    async createHold(i) {
      const same = [...holds.values()].find((h) => h.userId === i.userId && h.idempotencyKey === i.idempotencyKey);
      if (same) return same.id;
      const probe = { propertyId: i.propertyId, checkIn: i.checkIn, checkOut: i.checkOut };
      const mine = [...holds.values()].filter((h) => h.userId === i.userId && h.propertyId === i.propertyId && !h.consumed);
      const others = [...bookings.values(), ...[...holds.values()].filter((h) => live(h) && !mine.includes(h))];
      if (others.some((c) => overlap(c, probe))) throw new ApiError(409, "dates_unavailable");
      const id = `hold-${++seq}`;
      holds.set(id, { id, ...i, expiresAt: new Date(clock.now + i.holdMinutes * 60_000).toISOString(), providerOrderId: null, consumed: false });
      return id;
    },
    async getHold(id) { return holds.get(id) ?? null; },
    async getHoldByOrder(orderId) { return [...holds.values()].find((h) => h.providerOrderId === orderId) ?? null; },
    async attachOrder(id, orderId) { const h = holds.get(id); if (h.providerOrderId) return false; h.providerOrderId = orderId; return true; },
    async confirm(p) {
      const hold = [...holds.values()].find((h) => h.providerOrderId === p.orderId);
      if (!hold) return { outcome: "unknown_order", bookingId: null };
      const done = [...bookings.values()].find((b) => b.orderId === p.orderId);
      if (done) return done.paymentId === p.paymentId ? { outcome: "already_confirmed", bookingId: done.id } : { outcome: "duplicate_payment", bookingId: null };
      if (hold.userId === "deleted") return { outcome: "owner_deleted", bookingId: null };
      if (hold.amountMinor !== p.amountMinor || hold.currency !== p.currency) return { outcome: "amount_mismatch", bookingId: null };
      const probe = { propertyId: hold.propertyId, checkIn: hold.checkIn, checkOut: hold.checkOut };
      const rivals = [...bookings.values(), ...[...holds.values()].filter((h) => h !== hold && live(h))];
      if (rivals.some((c) => overlap(c, probe))) return { outcome: "dates_taken", bookingId: null };
      const id = `booking-${++seq}`;
      bookings.set(id, { id, userId: hold.userId, stayId: hold.propertyId, propertyId: hold.propertyId, checkIn: hold.checkIn, checkOut: hold.checkOut, guests: hold.guests, amountMinor: hold.amountMinor, currency: hold.currency, createdAt: "now", orderId: p.orderId, paymentId: p.paymentId });
      hold.consumed = true;
      return { outcome: "confirmed", bookingId: id };
    },
    async getBooking(id) { return bookings.get(id) ?? null; },
    async recordEvent(e) { events.push(e); },
    async hasEvent(id) { return events.some((e) => e.eventId === id); },
  };
}

function fakeProvider() {
  const state = { orders: [], refunds: [], paid: new Map(), webhookSecret: "good" };
  return {
    state,
    publicKeyId: () => "rzp_test_key",
    async createOrder(o) { const orderId = `order_${state.orders.length + 1}AAAAAA`; state.orders.push({ ...o, orderId }); return { orderId, keyId: "rzp_test_key" }; },
    async verifyPayment({ orderId, paymentId, signature }) {
      const p = state.paid.get(paymentId);
      if (signature !== "a".repeat(64) || !p || p.orderId !== orderId) return { ok: false };
      if (p.refunded) return { ok: false, refundedPaymentId: paymentId };
      return { ok: true, payment: { orderId, paymentId, amountMinor: p.amountMinor, currency: p.currency } };
    },
    async parseWebhook(raw, signature, eventId) {
      if (signature !== state.webhookSecret) return null;
      const e = JSON.parse(raw);
      return { eventId, type: e.type, captured: e.captured ?? null, orderId: e.orderId ?? null };
    },
    async refund(paymentId, amountMinor) {
      if (state.refundFails) throw new ApiError(502, "unavailable");
      state.refunds.push({ paymentId, amountMinor });
    },
  };
}

let clock, store, provider, core;
beforeEach(() => {
  clock = { now: NOW };
  store = fakeStore(clock);
  provider = fakeProvider();
  core = createBookingCore({
    store, provider, holdMinutes: 15,
    getPricing: async (id) => { if (id !== "property-cabin") throw new ApiError(404, "stay_not_found"); return PRICING; },
    chargeConfig: () => ({ currency: "INR", usdToInr: 85 }),
    today: () => "2026-12-06",
    now: () => clock.now,
  });
});

async function pay(key = KEY_A, over = {}) {
  const checkout = await core.checkout("user_1", { ...body, ...over }, key);
  const paymentId = `pay_${checkout.orderId.slice(6)}`;
  provider.state.paid.set(paymentId, { orderId: checkout.orderId, amountMinor: checkout.amountMinor, currency: checkout.currency });
  return { checkout, verify: { orderId: checkout.orderId, paymentId, signature: "a".repeat(64) } };
}
const code = (promise) => promise.then(() => null, (e) => (e instanceof ApiError ? `${e.status}:${e.message}` : `other:${e.message}`));

test("quote prices on the server: nights x price + cleaning, then converts to the charge currency", async () => {
  const quote = await core.quote("user_1", body);
  assert.equal(quote.available, true);
  assert.equal(quote.breakdown.totalMinor, 35000);
  assert.deepEqual(quote.charge, { amountMinor: 2975000, currency: "INR" });
});

test("quote rejects rule breaks and unknown stays, and reports taken dates as unavailable", async () => {
  assert.equal(await code(core.quote("user_1", { ...body, guests: 9 })), "400:too_many_guests");
  assert.equal(await code(core.quote("user_1", { ...body, checkOut: "2026-12-11" })), "400:below_min_nights");
  assert.equal(await code(core.quote("user_1", { ...body, stayId: "property-nope" })), "404:stay_not_found");
  const { verify } = await pay();
  await core.verify("user_1", verify);
  assert.equal((await core.quote("user_1", body)).available, false);
  assert.equal((await core.quote("user_1", { ...body, checkIn: "2026-12-13", checkOut: "2026-12-15" })).available, true, "check-out day is free");
});

test("checkout charges the server's amount and creates the order once per idempotency key", async () => {
  const first = await core.checkout("user_1", body, KEY_A);
  const again = await core.checkout("user_1", body, KEY_A);
  assert.equal(first.amountMinor, 2975000);
  assert.equal(provider.state.orders.length, 1);
  assert.equal(provider.state.orders[0].amountMinor, 2975000);
  assert.deepEqual(again, first);
  assert.equal(store.bookings.size, 0, "no booking before payment");
});

test("a second guest cannot hold nights another guest holds", async () => {
  await core.checkout("user_1", body, KEY_A);
  assert.equal(await code(core.checkout("user_2", body, KEY_B)), "409:dates_unavailable");
  assert.equal(await code(core.checkout("user_2", { ...body, checkIn: "2026-12-12", checkOut: "2026-12-15" }, KEY_B)), "409:dates_unavailable");
  assert.equal((await core.checkout("user_2", { ...body, checkIn: "2026-12-13", checkOut: "2026-12-15" }, KEY_B)).orderId.startsWith("order_"), true);
});

test("an expired hold frees the nights", async () => {
  await core.checkout("user_1", body, KEY_A);
  clock.now += 16 * 60_000;
  assert.equal((await core.checkout("user_2", body, KEY_B)).holdId !== undefined, true);
});

test("verify creates the booking only after the provider confirms, and a replay returns the same booking", async () => {
  const { verify } = await pay();
  const booking = await core.verify("user_1", verify);
  assert.equal(booking.checkIn, "2026-12-10");
  assert.equal("userId" in booking, false, "owner id is not returned");
  assert.equal(store.bookings.size, 1);
  assert.equal((await core.verify("user_1", verify)).id, booking.id);
  assert.equal(store.bookings.size, 1);
});

test("verify turns away a bad signature, an unpaid order and somebody else's order, creating nothing", async () => {
  const { verify } = await pay();
  assert.equal(await code(core.verify("user_1", { ...verify, signature: "b".repeat(64) })), "400:payment_unverified");
  assert.equal(await code(core.verify("user_1", { ...verify, paymentId: "pay_unknownAAAA" })), "400:payment_unverified");
  assert.equal(await code(core.verify("user_2", verify)), "403:forbidden");
  assert.equal(await code(core.verify("user_1", { ...verify, orderId: "order_zzzzzzzz" })), "400:payment_unverified");
  assert.equal(store.bookings.size, 0);
});

test("a payment that arrives after someone else took the nights is refunded, not booked", async () => {
  const { verify, checkout } = await pay(KEY_A);
  clock.now += 16 * 60_000;
  const rival = await pay(KEY_B, {});
  await core.verify("user_1", rival.verify).catch(() => null);
  assert.equal(await code(core.verify("user_1", verify)), "409:dates_unavailable_refunded");
  assert.deepEqual(provider.state.refunds, [{ paymentId: verify.paymentId, amountMinor: checkout.amountMinor }]);
  assert.equal(store.bookings.size, 1);
});

test("an amount the hold did not expect is refunded and never booked", async () => {
  const { verify, checkout } = await pay();
  provider.state.paid.get(verify.paymentId).amountMinor = checkout.amountMinor - 1;
  assert.equal(await code(core.verify("user_1", verify)), "409:dates_unavailable_refunded");
  assert.equal(provider.state.refunds.length, 1);
  assert.equal(store.bookings.size, 0);
});

test("the webhook needs a valid signature, books a captured payment once, and ignores other events", async () => {
  const { checkout, verify } = await pay();
  const captured = { orderId: verify.orderId, paymentId: verify.paymentId, amountMinor: checkout.amountMinor, currency: checkout.currency };
  const raw = JSON.stringify({ type: "payment.captured", captured, orderId: verify.orderId });

  assert.equal(await code(core.webhook(raw, "forged", "evt_1")), "400:bad_request");
  assert.equal(store.bookings.size, 0);

  assert.deepEqual(await core.webhook(raw, "good", "evt_1"), { handled: true });
  assert.deepEqual(await core.webhook(raw, "good", "evt_1"), { handled: true });
  assert.equal(store.bookings.size, 1, "replay does not book twice");
  assert.equal(await core.verify("user_1", verify).then((b) => b.id), [...store.bookings.keys()][0], "verify after webhook agrees");

  assert.deepEqual(await core.webhook(JSON.stringify({ type: "payment.failed" }), "good", "evt_2"), { handled: false });
  assert.equal(store.events.length, 3);
  assert.equal(JSON.stringify(store.events).includes("card"), false);
});

test("a refund happens once even when the webhook and verify both see the same lost payment", async () => {
  const { verify, checkout } = await pay(KEY_A);
  clock.now += 16 * 60_000;
  const rival = await pay(KEY_B, {});
  await core.verify("user_1", rival.verify);
  const captured = { orderId: verify.orderId, paymentId: verify.paymentId, amountMinor: checkout.amountMinor, currency: checkout.currency };
  const raw = JSON.stringify({ type: "payment.captured", captured, orderId: verify.orderId });

  assert.deepEqual(await core.webhook(raw, "good", "evt_a"), { handled: true });
  assert.equal(await code(core.verify("user_1", verify)), "409:dates_unavailable_refunded");
  assert.deepEqual(await core.webhook(raw, "good", "evt_a"), { handled: true });
  assert.equal(provider.state.refunds.length, 1, "refunded exactly once");
});

test("a refund that fails is written down as pending and tried again on the next delivery", async () => {
  const { verify, checkout } = await pay(KEY_A);
  provider.state.paid.get(verify.paymentId).amountMinor = checkout.amountMinor + 5;
  provider.state.refundFails = true;
  assert.equal(await code(core.verify("user_1", verify)), "409:refund_pending");
  assert.equal(store.events.some((e) => e.outcome === "refund_pending"), true);
  assert.equal(provider.state.refunds.length, 0);

  provider.state.refundFails = false;
  assert.equal(await code(core.verify("user_1", verify)), "409:dates_unavailable_refunded");
  assert.equal(provider.state.refunds.length, 1);
});

test("a total above the payment limit is refused before any hold or order is made", async () => {
  const limited = createBookingCore({
    store, provider, holdMinutes: 15,
    getPricing: async () => PRICING,
    chargeConfig: () => ({ currency: "INR", usdToInr: 85, maxMinor: 2_000_000 }),
    today: () => "2026-12-06",
    now: () => clock.now,
  });
  assert.equal(await code(limited.quote("user_1", body)), "400:amount_too_high");
  assert.equal(await code(limited.checkout("user_1", body, KEY_A)), "400:amount_too_high");
  assert.equal(store.holds.size, 0);
});

test("a guest's own live hold does not make their own dates unavailable, but blocks other guests", async () => {
  await core.checkout("user_1", body, KEY_A);
  assert.equal((await core.quote("user_1", body)).available, true);
  assert.equal((await core.quote("user_2", body)).available, false);
  assert.deepEqual((await core.availability("user_1", "property-cabin", "2026-12-01", "2027-01-01")).ranges, []);
  assert.equal((await core.availability("user_2", "property-cabin", "2026-12-01", "2027-01-01")).ranges.length, 1);
});

test("reusing a checkout key for different dates is refused instead of returning the old order", async () => {
  await core.checkout("user_1", body, KEY_A);
  assert.equal(await code(core.checkout("user_1", { ...body, checkOut: "2026-12-14" }, KEY_A)), "409:idempotency_conflict");
  assert.equal(await code(core.checkout("user_1", { ...body, guests: 1 }, KEY_A)), "409:idempotency_conflict");
});

test("a webhook whose refund fails answers with an error so the provider delivers it again", async () => {
  const { verify, checkout } = await pay(KEY_A);
  provider.state.paid.get(verify.paymentId).amountMinor = checkout.amountMinor + 5;
  provider.state.refundFails = true;
  const captured = { orderId: verify.orderId, paymentId: verify.paymentId, amountMinor: checkout.amountMinor + 5, currency: checkout.currency };
  const raw = JSON.stringify({ type: "payment.captured", captured, orderId: verify.orderId });
  assert.equal(await code(core.webhook(raw, "good", "evt_r1")), "503:unavailable");
  provider.state.refundFails = false;
  assert.deepEqual(await core.webhook(raw, "good", "evt_r1"), { handled: true });
  assert.equal(provider.state.refunds.length, 1);
});

test("a payment for a hold whose guest deleted their account is refunded, not booked", async () => {
  const { verify } = await pay(KEY_A);
  [...store.holds.values()][0].userId = "deleted";
  const hold = [...store.holds.values()][0];
  hold.userId = "deleted";
  // The deleted guest cannot call verify, so the webhook is the path that sees this payment.
  const captured = { orderId: verify.orderId, paymentId: verify.paymentId, amountMinor: hold.amountMinor, currency: hold.currency };
  await core.webhook(JSON.stringify({ type: "payment.captured", captured, orderId: verify.orderId }), "good", "evt_del");
  assert.equal(store.bookings.size, 0);
  assert.equal(provider.state.refunds.length, 1);
});

test("a second payment on an already booked order is refunded", async () => {
  const { verify, checkout } = await pay(KEY_A);
  await core.verify("user_1", verify);
  const second = { orderId: verify.orderId, paymentId: "pay_secondAAAA", amountMinor: checkout.amountMinor, currency: checkout.currency };
  await core.webhook(JSON.stringify({ type: "payment.captured", captured: second, orderId: verify.orderId }), "good", "evt_dup");
  assert.equal(store.bookings.size, 1);
  assert.deepEqual(provider.state.refunds, [{ paymentId: "pay_secondAAAA", amountMinor: checkout.amountMinor }]);
});

test("the app's check after the webhook already refunded the payment shows the refund, not a vague failure", async () => {
  const { verify, checkout } = await pay(KEY_A);
  const wrong = { orderId: verify.orderId, paymentId: verify.paymentId, amountMinor: checkout.amountMinor + 1, currency: checkout.currency };
  await core.webhook(JSON.stringify({ type: "payment.captured", captured: wrong, orderId: verify.orderId }), "good", "evt_mismatch");
  provider.state.paid.get(verify.paymentId).refunded = true;
  assert.equal(await code(core.verify("user_1", verify)), "409:dates_unavailable_refunded");
  assert.equal(store.bookings.size, 0);
});

test("a payment refunded by hand elsewhere never becomes a booking", async () => {
  const { verify } = await pay(KEY_A);
  provider.state.paid.get(verify.paymentId).refunded = true;
  assert.equal(await code(core.verify("user_1", verify)), "400:payment_unverified");
  assert.equal(store.bookings.size, 0);
});
