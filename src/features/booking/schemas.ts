import { z } from "zod";

import { nightsBetween, parseIsoDate } from "./rules";

// What the app may send to the booking routes. Strict: nothing extra, and never an amount, a price
// or a currency, because the server decides those.

const MAX_GUESTS_INPUT = 50;
const MAX_AVAILABILITY_DAYS = 400;

const isoDate = z.string().refine((value) => parseIsoDate(value) !== null, "invalid_date");

// Sanity ids look like `property-<slug>`.
export const stayIdSchema = z.string().regex(/^property-[a-z0-9-]{1,90}$/);

const stayDatesShape = {
  stayId: stayIdSchema,
  checkIn: isoDate,
  checkOut: isoDate,
  guests: z.number().int().min(1).max(MAX_GUESTS_INPUT),
};

export const quoteBodySchema = z.object(stayDatesShape).strict();
export const checkoutBodySchema = z.object(stayDatesShape).strict();

export const idempotencyKeySchema = z.uuid();

export const verifyBodySchema = z
  .object({
    orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
    paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
    signature: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export const availabilityQuerySchema = z
  .object({ stayId: stayIdSchema, from: isoDate, to: isoDate })
  .strict()
  .refine((q) => {
    const days = nightsBetween(q.from, q.to);
    return days >= 1 && days <= MAX_AVAILABILITY_DAYS;
  }, "invalid_range");

export const bookingIdSchema = z.uuid();

export type QuoteBody = z.infer<typeof quoteBodySchema>;
export type CheckoutBody = z.infer<typeof checkoutBodySchema>;
export type VerifyBody = z.infer<typeof verifyBodySchema>;
