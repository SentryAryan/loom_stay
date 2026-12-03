// node --import ./scripts/register-ts-resolver.mjs --test scripts/understand-query.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseQuery, countActiveFilters } from "../src/features/stays/search-stays.ts";
import { needsModel, normalizeQuery, toParsedQuery } from "../src/features/stays/understand-query.ts";

const gate = (text) => needsModel(text, parseQuery(text));

const emptyOutput = {
  maxPrice: null,
  amenities: [],
  excludedAmenities: [],
  categories: [],
  excludedCategories: [],
  rankingText: "",
};

test("the regex reads plain negation itself, so the model is not asked", () => {
  const cases = [
    ["cabin, no pets, under three hundred", { maxPrice: 300, categories: ["cabin"], excludedAmenities: ["pets"], amenities: [] }],
    ["quiet place away from the city", { maxPrice: null, categories: [], excludedCategories: ["city"], words: ["quiet"] }],
    ["beach house without a pool", { categories: ["beach"], excludedAmenities: ["pool"], amenities: [] }],
    ["villa not in the city", { categories: ["villa"], excludedCategories: ["city"] }],
    ["no pets", { amenities: [], excludedAmenities: ["pets"] }],
  ];
  for (const [text, expected] of cases) {
    const parsed = parseQuery(text);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(parsed[key], value, `${text} -> ${key}`);
    assert.equal(gate(text), false, text);
  }
});

test("prices written in words, k or currency words are read in code", () => {
  const cases = [
    ["cabin under three hundred", 300],
    ["villa around 250 dollars", 250],
    ["a place for 250 bucks", 250],
    ["stay under 2k", 2000],
    ["under two hundred and fifty", 250],
    ["below a thousand", 1000],
    ["under $300", 300],
    ["max 450", 450],
  ];
  for (const [text, price] of cases) {
    assert.equal(parseQuery(text).maxPrice, price, text);
    assert.equal(gate(text), false, text);
  }
});

test("positive phrases still read as before", () => {
  const parsed = parseQuery("quiet pet friendly cabin with a hot tub under $300");
  assert.deepEqual(parsed.amenities, ["hot-tub", "pets"]);
  assert.deepEqual(parsed.categories, ["cabin"]);
  assert.deepEqual(parsed.excludedAmenities, []);
  assert.equal(parsed.maxPrice, 300);
  assert.deepEqual(parsed.words, ["quiet"]);
});

test("gate asks the model for what the code cannot read", () => {
  for (const text of ["no stairs please", "not too pricey", "stay around two fifty", "a cozy place, 2025"]) {
    assert.equal(gate(text), true, text);
  }
});

test("gate skips sentences the regex already reads", () => {
  for (const text of [
    "dog friendly cabin with hot tub under $300",
    "quiet pet friendly cabin with a hot tub under $300",
    "cozy fireplace",
    "quiet romantic getaway",
    "",
  ]) {
    assert.equal(gate(text), false, text);
  }
});

test("normalizeQuery lowercases, trims and collapses spaces", () => {
  assert.equal(normalizeQuery("  Quiet   CABIN \n"), "quiet cabin");
});

test("model exclusions win over requests for the same thing", () => {
  const text = "cabin no pets";
  const result = toParsedQuery(
    { ...emptyOutput, amenities: ["pets", "pool"], excludedAmenities: ["pets"], categories: ["cabin", "city"], excludedCategories: ["city"] },
    text,
    parseQuery(text),
  );
  assert.deepEqual(result.amenities, ["pool"]);
  assert.deepEqual(result.excludedAmenities, ["pets"]);
  assert.deepEqual(result.categories, ["cabin"]);
  assert.deepEqual(result.excludedCategories, ["city"]);
});

test("wanted categories that are just the complement of the exclusion are dropped", () => {
  // Seen on the free router for "quiet place away from the city".
  const text = "quiet place away from the city";
  const result = toParsedQuery(
    { ...emptyOutput, categories: ["cabin", "beach", "villa"], excludedCategories: ["city"], rankingText: "quiet" },
    text,
    parseQuery(text),
  );
  assert.deepEqual(result.categories, []);
  assert.deepEqual(result.excludedCategories, ["city"]);
  assert.deepEqual(result.words, ["quiet"]);
});

test("a genuinely wanted category survives next to an exclusion", () => {
  const text = "beach or villa, not in the city";
  const result = toParsedQuery({ ...emptyOutput, categories: ["beach", "villa"], excludedCategories: ["city"] }, text, parseQuery(text));
  assert.deepEqual(result.categories, ["beach", "villa"]);
});

test("lists are de-duplicated", () => {
  const result = toParsedQuery({ ...emptyOutput, amenities: ["pool", "pool"], categories: ["villa", "villa"] }, "villa pool", parseQuery("villa pool"));
  assert.deepEqual(result.amenities, ["pool"]);
  assert.deepEqual(result.categories, ["villa"]);
});

test("regex price wins when it found one", () => {
  const text = "cabin under $200";
  assert.equal(toParsedQuery({ ...emptyOutput, maxPrice: 999 }, text, parseQuery(text)).maxPrice, 200);
});

test("a spelled-out price from the model is trusted", () => {
  const text = "cabin under three hundred";
  assert.equal(toParsedQuery({ ...emptyOutput, maxPrice: 300 }, text, parseQuery(text)).maxPrice, 300);
});

test("a price that matches a number in the sentence is trusted", () => {
  const text = "villa around 250 dollars";
  assert.equal(toParsedQuery({ ...emptyOutput, maxPrice: 250 }, text, parseQuery(text)).maxPrice, 250);
});

test("a price that contradicts the digits in the sentence is dropped", () => {
  // The regex cannot price this one, so only the model's number is in play, and 900 is nowhere in it.
  const text = "a cozy place, 2025 vibes";
  assert.equal(parseQuery(text).maxPrice, null);
  assert.equal(toParsedQuery({ ...emptyOutput, maxPrice: 900 }, text, parseQuery(text)).maxPrice, null);
});

test("a thousands form like 2k allows a different number", () => {
  const text = "stay around 2k";
  assert.equal(toParsedQuery({ ...emptyOutput, maxPrice: 2000 }, text, parseQuery(text)).maxPrice, 2000);
});

test("ranking text becomes ranking words without filler", () => {
  const result = toParsedQuery({ ...emptyOutput, rankingText: "A quiet and romantic place" }, "x", parseQuery("x"));
  assert.deepEqual(result.words, ["quiet", "romantic"]);
});

test("excluded filters count as active filters", () => {
  const result = toParsedQuery({ ...emptyOutput, excludedAmenities: ["pets"], excludedCategories: ["city"] }, "x", parseQuery("x"));
  assert.equal(countActiveFilters(result), 2);
});
