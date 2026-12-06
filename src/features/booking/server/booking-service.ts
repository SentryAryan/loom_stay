import { createBookingCore } from "./booking-core";
import { HOLD_MINUTES, readChargeConfig } from "./booking-config";
import { bookingStore } from "./booking-store";
import { razorpayProvider } from "./razorpay-provider";
import { getStayPricing } from "./stay-pricing-server";

// Server only. The real wiring of the booking rules: Supabase for storage, Razorpay for payments,
// Sanity for prices. Swap the provider here to move to another gateway.
export const bookingService = createBookingCore({
  store: bookingStore,
  provider: razorpayProvider,
  getPricing: getStayPricing,
  chargeConfig: readChargeConfig,
  today: () => new Date().toISOString().slice(0, 10),
  now: () => Date.now(),
  holdMinutes: HOLD_MINUTES,
});
