import type { ChargeCurrency } from "./charge";

// What the app hands to the payment sheet and what comes back. The sheet itself is platform code:
// open-payment-sheet.native.ts (Razorpay's native SDK) and open-payment-sheet.web.ts (checkout.js).

export interface PaymentSheetRequest {
  keyId: string;
  orderId: string;
  amountMinor: number;
  currency: ChargeCurrency;
  description: string;
  /** Hex color for the sheet's accent. */
  themeColor: string;
}

export type PaymentSheetResult =
  | { status: "paid"; orderId: string; paymentId: string; signature: string }
  | { status: "cancelled" }
  | { status: "failed" }
  /** The native module is missing (an older build) or the web script could not load. */
  | { status: "unavailable" };

export const SHEET_TITLE = "Loom Stay";
