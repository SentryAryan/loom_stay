import { z } from "zod";

import { AMENITY_IDS, CATEGORY_IDS } from "./search-understanding-schema";

// What the app may send to /api/search-stays. The route owns the GROQ text (search-query.ts); the
// client sends only these values, so nobody can run their own query through it. `.strict()` turns
// away anything extra.
export const MAX_SEARCH_TEXT = 300;

export const searchParamsSchema = z
  .object({
    max: z.number().int().min(0).max(100_000).nullable(),
    categories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length),
    amenities: z.array(z.enum(AMENITY_IDS)).max(AMENITY_IDS.length),
    pets: z.boolean(),
    excludedCategories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length),
    excludedAmenities: z.array(z.enum(AMENITY_IDS)).max(AMENITY_IDS.length),
    noPets: z.boolean(),
    q: z.string().max(MAX_SEARCH_TEXT),
  })
  .strict();

export const searchBodySchema = z.object({ params: searchParamsSchema }).strict();
