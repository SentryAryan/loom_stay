import type { PaymentSheetRequest, PaymentSheetResult } from "./payment-sheet";

// Fallback for a platform with no payment sheet. Android and iOS use open-payment-sheet.native.ts,
// web uses open-payment-sheet.web.ts.
export async function openPaymentSheet(_request: PaymentSheetRequest): Promise<PaymentSheetResult> {
  return { status: "unavailable" };
}
