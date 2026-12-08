// Client-safe copies of the stay allow-list and limits the form needs. The server is the source of
// truth (`src/features/host/server/host-stay-rules.ts`); `scripts/host-stay-form.test.mjs` asserts
// these match it, so the client never imports server-only code (which pulls in @clerk/backend).

export const STAY_CATEGORIES = ["cabin", "beach", "city", "villa"] as const;
export const STAY_AMENITIES = [
  "hot-tub",
  "pool",
  "ocean-view",
  "fireplace",
  "lake-view",
  "city-view",
  "mountain-view",
  "workspace",
  "wifi",
  "kitchen",
  "air-conditioning",
  "parking",
  "garden",
] as const;

export const MAX_PHOTOS = 24;

export const BOUNDS = {
  title: { min: 3, max: 100 },
  place: { min: 1, max: 80 },
  altText: { min: 1, max: 200 },
  maxGuests: { min: 1, max: 30 },
  bedrooms: { min: 0, max: 20 },
  beds: { min: 1, max: 40 },
  baths: { min: 0.5, max: 20 },
  minNights: { min: 1, max: 60 },
  nightlyPrice: { min: 10, max: 5000 },
  cleaningFee: { min: 0, max: 1000 },
} as const;

export type StayCategory = (typeof STAY_CATEGORIES)[number];
export type StayAmenity = (typeof STAY_AMENITIES)[number];
