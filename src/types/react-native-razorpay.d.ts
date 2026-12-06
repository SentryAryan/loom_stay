// The package ships no types. Only the part this app uses.
declare module "react-native-razorpay" {
  export interface RazorpaySuccess {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }
  const RazorpayCheckout: { open(options: Record<string, unknown>): Promise<RazorpaySuccess> };
  export default RazorpayCheckout;
}
