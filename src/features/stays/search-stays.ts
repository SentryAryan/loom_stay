import { NUMBER_PHRASE, parseNumberWords } from "./price-words";
import type { AmenityId, Stay, StayCategory } from "./stays";

// Reads the sentence in code: price, pets, amenities and category become exact GROQ filters
// (see search-query.ts). The leftover words only rank, through Sanity's embeddings.

export interface ParsedQuery {
  maxPrice: number | null;
  amenities: readonly AmenityId[];
  categories: readonly StayCategory[];
  /** "No pets", "no pool": stays that have any of these are left out. `"pets"` means `petsAllowed != true`. */
  excludedAmenities: readonly AmenityId[];
  /** "Away from the city": stays in any of these categories are left out. */
  excludedCategories: readonly StayCategory[];
  /** Leftover words, sent to the embeddings to rank. They never filter. */
  words: readonly string[];
}

const amenityPhrases: readonly (readonly [AmenityId, RegExp])[] = [
  ["hot-tub", /\bhot\s*-?\s*tubs?\b|\bjacuzzi\b/],
  ["pets", /\bpet\s*-?\s*friendly\b|\bpets?\b|\bdogs?\b/],
  ["pool", /\bpools?\b/],
  ["ocean-view", /\bocean\s*-?\s*views?\b|\bsea\s*views?\b/],
  ["fireplace", /\bfire\s*places?\b/],
  ["lake-view", /\blake\s*-?\s*views?\b/],
  ["city-view", /\bcity\s*views?\b|\bskyline\b/],
  ["workspace", /\bworkspace\b|\bdesk\b/],
];

const categoryPhrases: readonly (readonly [StayCategory, RegExp])[] = [
  ["cabin", /\bcabins?\b/],
  ["beach", /\bbeach(es)?\b|\bbeachfront\b|\boceanfront\b/],
  ["city", /\bcity\b|\bdowntown\b|\bapartments?\b|\blofts?\b/],
  ["villa", /\bvillas?\b/],
];

// A budget is always read as a ceiling ("around 250" means up to 250).
const PRICE_CUE = "(?:under|below|less than|up to|upto|max(?:imum)?|within|around|about|budget of|budget|<)";
const CURRENCY = "(?:dollars?|bucks|usd)";

// Each attempt reads one way of writing a price; the first that matches wins.
const priceReaders: readonly (readonly [RegExp, (match: RegExpExecArray) => number | null])[] = [
  [
    new RegExp(`${PRICE_CUE}\\s*\\$?\\s*(\\d{2,5})\\b|\\$\\s*(\\d{2,5})\\s*(?:or less|max)?|\\b(\\d{2,5})\\s*${CURRENCY}\\b`),
    (match) => Number(match[1] ?? match[2] ?? match[3]),
  ],
  [new RegExp(`${PRICE_CUE}\\s*\\$?\\s*(\\d{1,2})\\s*k\\b`), (match) => Number(match[1]) * 1000],
  [
    new RegExp(`${PRICE_CUE}\\s*\\$?\\s*(${NUMBER_PHRASE})\\b|\\b(${NUMBER_PHRASE})\\s*${CURRENCY}\\b`),
    (match) => parseNumberWords(match[1] ?? match[2]),
  ],
];

// "no pets", "without a pool", "away from the city", "not in the city".
const NEGATOR = "(?:not in|not near|not at|away from|far from|outside of|outside|without|never|avoid|excluding|except|no|not)";

function negated(pattern: RegExp): RegExp {
  return new RegExp(`\\b${NEGATOR}\\s+(?:(?:a|an|any|the)\\s+)?(?:${pattern.source})`);
}

function readPrice(text: string): { price: number | null; rest: string } {
  for (const [reader, toPrice] of priceReaders) {
    const match = reader.exec(text);
    const price = match ? toPrice(match) : null;
    if (match && price !== null && Number.isFinite(price)) {
      return { price, rest: text.replace(reader, " ") };
    }
  }
  return { price: null, rest: text };
}

// Words that carry no meaning for ranking.
const fillerWords = new Set([
  "a", "an", "and", "the", "with", "in", "at", "near", "for", "to", "of", "on", "stay", "stays",
  "place", "home", "house", "night", "per", "a", "i", "want", "need", "find", "me", "some",
]);

/** The words of a (lowercase) text that are worth ranking on: no filler, no single letters. */
export function rankingWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !fillerWords.has(word));
}

function stripMatch(text: string, pattern: RegExp): { matched: boolean; rest: string } {
  const matched = pattern.test(text);
  return { matched, rest: matched ? text.replace(new RegExp(pattern, "g"), " ") : text };
}

interface Found<T> {
  wanted: T[];
  excluded: T[];
  rest: string;
}

// Negated mentions are read first ("no pets" must not be read as "pets"), then the plain ones.
function findPhrases<T extends string>(text: string, phrases: readonly (readonly [T, RegExp])[]): Found<T> {
  const wanted: T[] = [];
  const excluded: T[] = [];
  let rest = text;
  for (const [id, pattern] of phrases) {
    const negatedResult = stripMatch(rest, negated(pattern));
    if (negatedResult.matched) {
      excluded.push(id);
      rest = negatedResult.rest;
    }
    const result = stripMatch(rest, pattern);
    if (result.matched && !excluded.includes(id)) {
      wanted.push(id);
      rest = result.rest;
    } else if (result.matched) {
      rest = result.rest;
    }
  }
  return { wanted, excluded, rest };
}

export function parseQuery(query: string): ParsedQuery {
  const { price: maxPrice, rest: afterPrice } = readPrice(query.toLowerCase());
  const amenities = findPhrases(afterPrice, amenityPhrases);
  const categories = findPhrases(amenities.rest, categoryPhrases);

  return {
    maxPrice,
    amenities: amenities.wanted,
    categories: categories.wanted,
    excludedAmenities: amenities.excluded,
    excludedCategories: categories.excluded,
    words: rankingWords(categories.rest),
  };
}

// Immutable edits for the filter chips on the Search screen. Adding a wanted filter drops the same
// one from the excluded list, so a stay is never both required and forbidden.
export function withCategory(parsed: ParsedQuery, category: StayCategory, isOn: boolean): ParsedQuery {
  const rest = parsed.categories.filter((item) => item !== category);
  return {
    ...parsed,
    categories: isOn ? [...rest, category] : rest,
    excludedCategories: isOn ? parsed.excludedCategories.filter((item) => item !== category) : parsed.excludedCategories,
  };
}

export function withAmenity(parsed: ParsedQuery, amenity: AmenityId, isOn: boolean): ParsedQuery {
  const rest = parsed.amenities.filter((item) => item !== amenity);
  return {
    ...parsed,
    amenities: isOn ? [...rest, amenity] : rest,
    excludedAmenities: isOn ? parsed.excludedAmenities.filter((item) => item !== amenity) : parsed.excludedAmenities,
  };
}

export function withoutExcludedCategory(parsed: ParsedQuery, category: StayCategory): ParsedQuery {
  return { ...parsed, excludedCategories: parsed.excludedCategories.filter((item) => item !== category) };
}

export function withoutExcludedAmenity(parsed: ParsedQuery, amenity: AmenityId): ParsedQuery {
  return { ...parsed, excludedAmenities: parsed.excludedAmenities.filter((item) => item !== amenity) };
}

export function withMaxPrice(parsed: ParsedQuery, maxPrice: number | null): ParsedQuery {
  return { ...parsed, maxPrice };
}

export type SortId = "best" | "price-asc" | "price-desc" | "rating";

export const sortLabels: Record<SortId, string> = {
  best: "Best match",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  rating: "Top rated",
};

export const sortOrder: readonly SortId[] = ["best", "price-asc", "price-desc", "rating"];

/** "Best match" keeps the order Sanity returned (embeddings score, then rating); the others re-sort a copy of it. */
export function sortStays(list: readonly Stay[], sort: SortId): Stay[] {
  const copy = [...list];
  if (sort === "price-asc") return copy.sort((a, b) => a.pricePerNight - b.pricePerNight);
  if (sort === "price-desc") return copy.sort((a, b) => b.pricePerNight - a.pricePerNight);
  if (sort === "rating") return copy.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
  return copy;
}

export function countActiveFilters(parsed: ParsedQuery): number {
  return (
    (parsed.maxPrice !== null ? 1 : 0) +
    parsed.amenities.length +
    parsed.categories.length +
    parsed.excludedAmenities.length +
    parsed.excludedCategories.length
  );
}
