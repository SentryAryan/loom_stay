import { SHEET_TITLE, type PaymentSheetRequest, type PaymentSheetResult } from "./payment-sheet";

// Razorpay's code for "the guest closed the sheet" (the same on Android and iOS).
const USER_CANCELLED_CODE = 2;

export async function openPaymentSheet(request: PaymentSheetRequest): Promise<PaymentSheetResult> {
  // Loaded on demand: a build made before this module was added has no native side, and importing it
  // at startup would break the whole app instead of only this screen.
  let checkout;
  try {
    checkout = (await import("react-native-razorpay")).default;
  } catch {
    return { status: "unavailable" };
  }
  if (!checkout?.open) return { status: "unavailable" };

  try {
    const done = await checkout.open({
      key: request.keyId,
      order_id: request.orderId,
      amount: request.amountMinor,
      currency: request.currency,
      name: SHEET_TITLE,
      description: request.description,
      theme: { color: request.themeColor },
    });
    return { status: "paid", orderId: done.razorpay_order_id, paymentId: done.razorpay_payment_id, signature: done.razorpay_signature };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return { status: code === USER_CANCELLED_CODE ? "cancelled" : "failed" };
  }
}
