import { ApiError } from "../../stays/server/api-guard";

import type { ChargeConfig } from "../charge";

// Server only. Decided here, never by the app. BOOKING_CHARGE_CURRENCY is USD or INR; with INR,
// BOOKING_USD_TO_INR (rupees per dollar) is required. Both are plain env vars, not secrets.

export { HOLD_MINUTES } from "../rules";

export function readChargeConfig(): ChargeConfig {
  const currency = process.env.BOOKING_CHARGE_CURRENCY ?? "INR";
  if (currency === "USD") return { currency };
  if (currency !== "INR") throw new ApiError(503, "unavailable");
  const usdToInr = Number(process.env.BOOKING_USD_TO_INR);
  if (!Number.isFinite(usdToInr) || usdToInr <= 0) throw new ApiError(503, "unavailable");
  return { currency, usdToInr };
}
