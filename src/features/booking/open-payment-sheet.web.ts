import { SHEET_TITLE, type PaymentSheetRequest, type PaymentSheetResult } from "./payment-sheet";

// Razorpay's own script. It has no integrity hash to pin (Razorpay updates it in place), so it is
// loaded only when a guest actually starts paying, never at startup.
const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

interface RazorpayWindow {
  Razorpay?: new (options: Record<string, unknown>) => { open(): void };
}

let scriptReady: Promise<boolean> | null = null;

function loadScript(): Promise<boolean> {
  if ((window as unknown as RazorpayWindow).Razorpay) return Promise.resolve(true);
  scriptReady ??= new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptReady = null;
      script.remove();
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return scriptReady;
}

export async function openPaymentSheet(request: PaymentSheetRequest): Promise<PaymentSheetResult> {
  if (!(await loadScript())) return { status: "unavailable" };
  const Razorpay = (window as unknown as RazorpayWindow).Razorpay;
  if (!Razorpay) return { status: "unavailable" };

  return new Promise<PaymentSheetResult>((resolve) => {
    try {
      const sheet = new Razorpay({
        key: request.keyId,
        order_id: request.orderId,
        amount: request.amountMinor,
        currency: request.currency,
        name: SHEET_TITLE,
        description: request.description,
        theme: { color: request.themeColor },
        handler: (done: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
          resolve({ status: "paid", orderId: done.razorpay_order_id, paymentId: done.razorpay_payment_id, signature: done.razorpay_signature }),
        modal: { ondismiss: () => resolve({ status: "cancelled" }) },
      });
      sheet.open();
    } catch {
      resolve({ status: "failed" });
    }
  });
}
