import { rankingWords, type ParsedQuery } from "./search-stays";
import { CATEGORY_IDS, type SearchUnderstanding } from "./search-understanding-schema";
import type { StayCategory } from "./stays";

// Pure decisions around the model step: when to ask it, and how to trust what it says. No React,
// no network, so `node --test` can run it (scripts/understand-query.test.mjs).

const NEGATION = /\b(no|not|without|non|avoid|except|excluding|exclude|never|nothing|don'?t|doesn'?t|anything but|away from|far from)\b/;
const CURRENCY_WORDS = /\b(bucks|dollars?|usd|bux)\b/;
const PRICE_CUE = /\b(under|below|less than|up to|max|maximum|around|about|budget|cheap|within|upto)\b|\$/;
const NUMBER_WORDS =
  /\b(ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|grand|\d+\s*k)\b/;
const LOOSE_DIGITS = /\b\d{2,5}\b/;

export function normalizeQuery(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * True only when something in the sentence is still unread after the regex parser is done: a
 * negation word left over (it could not tie it to a known amenity or category, as in "no stairs"
 * or "not too pricey"), or a price it could not read ("two fifty"). Plain negation ("no pets",
 * "away from the city") and prices in digits or common words are handled in code, instantly and
 * for free, so the slow, quota-limited model only sees the rest.
 */
export function needsModel(text: string, parsed: ParsedQuery): boolean {
  const sentence = normalizeQuery(text);
  if (!sentence) return false;
  if (NEGATION.test(parsed.words.join(" "))) return true;
  if (parsed.maxPrice !== null) return false;
  if (CURRENCY_WORDS.test(sentence) || LOOSE_DIGITS.test(sentence)) return true;
  return PRICE_CUE.test(sentence) && NUMBER_WORDS.test(sentence);
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

/**
 * Free models sometimes answer "away from the city" with every other category as wanted (seen on
 * the free router). That is the exclusion said twice and it would narrow results for no reason, so
 * when the wanted categories are exactly everything that is not excluded, they are dropped. Any
 * wanted category that is also excluded is dropped too (the exclusion wins).
 */
function withoutComplement(wanted: StayCategory[], excluded: StayCategory[]): StayCategory[] {
  const allowed = wanted.filter((id) => !excluded.includes(id));
  const isComplement =
    excluded.length > 0 &&
    allowed.length === CATEGORY_IDS.length - excluded.length &&
    CATEGORY_IDS.every((id) => excluded.includes(id) || allowed.includes(id));
  return isComplement ? [] : allowed;
}

/**
 * Keeps the model's price only when it is believable: with digits in the sentence it must be one of
 * them (or a "2k" style number); with none (spelled out) the range check done by the schema is all
 * there is. Otherwise the regex price (possibly null) stands.
 */
function trustedPrice(sentence: string, modelPrice: number | null, regexPrice: number | null): number | null {
  if (regexPrice !== null) return regexPrice;
  if (modelPrice === null) return null;
  const digits = (sentence.match(/\d+/g) ?? []).map(Number);
  const hasThousandsForm = /\d\s*k\b/.test(sentence);
  if (digits.length > 0 && !digits.includes(modelPrice) && !hasThousandsForm) return null;
  return modelPrice;
}

/**
 * Turns a validated model answer into the filters the rest of the app already understands. An
 * exclusion beats a request for the same thing, lists are de-duplicated, and the regex price wins
 * when it found one, since it only matches explicit digits.
 */
export function toParsedQuery(output: SearchUnderstanding, text: string, regex: ParsedQuery): ParsedQuery {
  const excludedAmenities = unique(output.excludedAmenities);
  const excludedCategories = unique(output.excludedCategories);
  return {
    maxPrice: trustedPrice(normalizeQuery(text), output.maxPrice, regex.maxPrice),
    amenities: unique(output.amenities).filter((id) => !excludedAmenities.includes(id)),
    categories: withoutComplement(unique(output.categories), excludedCategories),
    excludedAmenities,
    excludedCategories,
    words: rankingWords(output.rankingText),
  };
}
