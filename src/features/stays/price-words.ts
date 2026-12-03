// Reads prices written in words ("three hundred", "two hundred and fifty", "a thousand") so the
// regex parser can turn them into a number without asking a model. No imports: pure.

const UNITS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19,
};

const TENS: Readonly<Record<string, number>> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const WORD_ALTERNATIVES = [...Object.keys(UNITS), ...Object.keys(TENS), "hundred", "thousand"].join("|");

/** Regex source for a run of number words, such as "three hundred" or "seventy-five". */
export const NUMBER_PHRASE = `(?:a\\s+)?(?:${WORD_ALTERNATIVES})(?:[\\s-]+(?:and[\\s-]+)?(?:${WORD_ALTERNATIVES}))*`;

const MIN_PRICE_WORDS_VALUE = 10;

/**
 * "three hundred" -> 300. Returns null for anything it cannot read with confidence, including a
 * unit followed straight by a tens word ("two fifty", which could mean 250 or 52): the model
 * path gets those instead.
 */
export function parseNumberWords(phrase: string): number | null {
  const tokens = phrase
    .toLowerCase()
    .split(/[\s-]+/)
    .filter((token) => token && token !== "and" && token !== "a");
  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let previous: "unit" | "tens" | "scale" | null = null;
  for (const token of tokens) {
    if (token in UNITS) {
      current += UNITS[token];
      previous = "unit";
    } else if (token in TENS) {
      if (previous === "unit") return null;
      current += TENS[token];
      previous = "tens";
    } else if (token === "hundred") {
      current = (current || 1) * 100;
      previous = "scale";
    } else if (token === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
      previous = "scale";
    } else {
      return null;
    }
  }
  const value = total + current;
  return value >= MIN_PRICE_WORDS_VALUE ? value : null;
}
