// What the guest is actually charged. Stay prices are USD cents; Razorpay's test account may only
// take INR, so the charge can be converted at one fixed rate that lives in server config (never
// sent by the app). Whichever currency is charged is stored on the hold and the booking.

export type ChargeCurrency = "USD" | "INR";

export interface ChargeConfig {
  currency: ChargeCurrency;
  /** INR per USD, e.g. 85. Only read when currency is INR. */
  usdToInr?: number;
  /** Largest single charge the payment provider accepts, in minor units of the charge currency. */
  maxMinor?: number;
}

export interface ChargeAmount {
  amountMinor: number;
  currency: ChargeCurrency;
}

const MAX_RATE = 1_000;

export function toChargeAmount(totalUsdMinor: number, config: ChargeConfig): ChargeAmount {
  if (!Number.isInteger(totalUsdMinor) || totalUsdMinor < 1) throw new Error("invalid_charge_amount");
  if (config.currency === "USD") return { amountMinor: totalUsdMinor, currency: "USD" };
  const rate = config.usdToInr;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0 || rate > MAX_RATE) {
    throw new Error("invalid_charge_config");
  }
  // 1 cent x rate rupees-per-dollar = rate paise.
  return { amountMinor: Math.round(totalUsdMinor * rate), currency: "INR" };
}
