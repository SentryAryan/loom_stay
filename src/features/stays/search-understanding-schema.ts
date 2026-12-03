import { z } from "zod";

import type { AmenityId, StayCategory } from "./stays";

// The one shape the model is allowed to answer with. Shared by the API route (which asks for it)
// and the app (which re-checks it). Every list is enum-constrained, so the model cannot invent a
// filter; code still validates the result (see understand-query.ts).

export const AMENITY_IDS = [
  "hot-tub",
  "pets",
  "pool",
  "ocean-view",
  "fireplace",
  "lake-view",
  "city-view",
  "workspace",
] as const satisfies readonly AmenityId[];

export const CATEGORY_IDS = ["cabin", "beach", "city", "villa"] as const satisfies readonly StayCategory[];

export const MIN_PRICE = 10;
export const MAX_PRICE = 5000;
export const MAX_RANKING_TEXT = 120;
export const MAX_SENTENCE_LENGTH = 300;

export const searchUnderstandingSchema = z.object({
  maxPrice: z.number().int().min(MIN_PRICE).max(MAX_PRICE).nullable(),
  amenities: z.array(z.enum(AMENITY_IDS)).max(AMENITY_IDS.length),
  excludedAmenities: z.array(z.enum(AMENITY_IDS)).max(AMENITY_IDS.length),
  categories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length),
  excludedCategories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length),
  rankingText: z.string().max(MAX_RANKING_TEXT),
});

export type SearchUnderstanding = z.infer<typeof searchUnderstandingSchema>;

export const requestBodySchema = z.object({
  sentence: z.string().trim().min(1).max(MAX_SENTENCE_LENGTH),
});
