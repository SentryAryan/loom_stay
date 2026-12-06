import { ApiError } from "../../stays/server/api-guard";

import type { ChargeConfig } from "../charge";

// Server only. Decided here, never by the app. BOOKING_CHARGE_CURRENCY is USD or INR; with INR,
// BOOKING_USD_TO_INR (rupees per dollar) is required. Both are plain env vars, not secrets.

export { HOLD_MINUTES } from "../rules";

// Razorpay refuses single payments above its limit (Rs 75,000 on this account today), so the server stops
// a bigger total before the guest reaches the sheet. BOOKING_MAX_CHARGE_INR (rupees) raises or lowers it.
const DEFAULT_MAX_CHARGE_INR = 75_000;

export function readChargeConfig(): ChargeConfig {
  const currency = process.env.BOOKING_CHARGE_CURRENCY ?? "INR";
  if (currency === "USD") return { currency };
  if (currency !== "INR") throw new ApiError(503, "unavailable");
  const usdToInr = Number(process.env.BOOKING_USD_TO_INR);
  if (!Number.isFinite(usdToInr) || usdToInr <= 0) throw new ApiError(503, "unavailable");
  const maxRupees = Number(process.env.BOOKING_MAX_CHARGE_INR ?? DEFAULT_MAX_CHARGE_INR);
  const maxMinor = Number.isFinite(maxRupees) && maxRupees > 0 ? Math.round(maxRupees * 100) : DEFAULT_MAX_CHARGE_INR * 100;
  return { currency, usdToInr, maxMinor };
}
