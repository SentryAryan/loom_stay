// node --import ./scripts/register-ts-resolver.mjs --test scripts/booking-server.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { toChargeAmount } from "../src/features/booking/charge.ts";
import {
  availabilityQuerySchema,
  checkoutBodySchema,
  idempotencyKeySchema,
  quoteBodySchema,
  verifyBodySchema,
} from "../src/features/booking/schemas.ts";
import { hmacSha256Hex, safeEqual } from "../src/features/booking/server/signatures.ts";

test("toChargeAmount keeps USD as is and converts to INR paise at a fixed rate", () => {
  assert.deepEqual(toChargeAmount(43200, { currency: "USD" }), { amountMinor: 43200, currency: "USD" });
  assert.deepEqual(toChargeAmount(43200, { currency: "INR", usdToInr: 85 }), { amountMinor: 3672000, currency: "INR" });
  assert.equal(toChargeAmount(101, { currency: "INR", usdToInr: 84.5 }).amountMinor, 8535);
});

test("toChargeAmount refuses a missing or silly rate instead of guessing", () => {
  for (const usdToInr of [undefined, 0, -3, NaN, 10_000]) {
    assert.throws(() => toChargeAmount(100, { currency: "INR", usdToInr }), /invalid_charge_config/);
  }
  assert.throws(() => toChargeAmount(0, { currency: "USD" }), /invalid_charge_amount/);
  assert.throws(() => toChargeAmount(1.5, { currency: "USD" }), /invalid_charge_amount/);
});

test("hmacSha256Hex matches the RFC 4231 test vector and safeEqual compares in full", async () => {
  const mac = await hmacSha256Hex("Jefe", "what do ya want for nothing?");
  assert.equal(mac, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  assert.equal(safeEqual(mac, mac), true);
  assert.equal(safeEqual(mac, mac.slice(0, -1) + "0"), false);
  assert.equal(safeEqual(mac, mac.slice(0, -2)), false);
  assert.equal(safeEqual("", ""), true);
});

const good = { stayId: "property-forest-cabin", checkIn: "2026-12-10", checkOut: "2026-12-13", guests: 2 };

test("quote and checkout bodies accept only real values and no extra keys", () => {
  assert.equal(quoteBodySchema.safeParse(good).success, true);
  assert.equal(checkoutBodySchema.safeParse(good).success, true);
  const bad = [
    { ...good, stayId: "x; drop" },
    { ...good, stayId: "" },
    { ...good, checkIn: "2026-02-30" },
    { ...good, guests: 0 },
    { ...good, guests: 2.5 },
    { ...good, guests: 99 },
    { ...good, amount: 1 },
    { ...good, price: 1 },
  ];
  for (const body of bad) assert.equal(quoteBodySchema.safeParse(body).success, false, JSON.stringify(body));
  assert.equal(checkoutBodySchema.safeParse({ ...good, amount: 1 }).success, false);
});

test("verify body wants well-formed Razorpay ids and a hex signature", () => {
  const ok = { orderId: "order_Abc123", paymentId: "pay_Def456", signature: "a".repeat(64) };
  assert.equal(verifyBodySchema.safeParse(ok).success, true);
  for (const patch of [{ orderId: "x" }, { paymentId: "order_1" }, { signature: "zz" }, { signature: "A".repeat(64) }, { extra: 1 }]) {
    assert.equal(verifyBodySchema.safeParse({ ...ok, ...patch }).success, false, JSON.stringify(patch));
  }
});

test("availability query bounds the range", () => {
  assert.equal(availabilityQuerySchema.safeParse({ stayId: "property-a", from: "2026-12-01", to: "2027-01-01" }).success, true);
  assert.equal(availabilityQuerySchema.safeParse({ stayId: "property-a", from: "2026-12-01", to: "2028-12-01" }).success, false);
  assert.equal(availabilityQuerySchema.safeParse({ stayId: "property-a", from: "2026-12-05", to: "2026-12-01" }).success, false);
});

test("idempotency keys are uuids", () => {
  assert.equal(idempotencyKeySchema.safeParse("3f1c9d2e-8b7a-4c5d-9e0f-1a2b3c4d5e6f").success, true);
  assert.equal(idempotencyKeySchema.safeParse("hello").success, false);
  assert.equal(idempotencyKeySchema.safeParse(null).success, false);
});
