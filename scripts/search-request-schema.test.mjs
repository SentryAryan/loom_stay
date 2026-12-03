// node --import ./scripts/register-ts-resolver.mjs --test scripts/search-request-schema.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildSearchRequest } from "../src/features/stays/search-query.ts";
import { searchBodySchema } from "../src/features/stays/search-request-schema.ts";
import { parseQuery } from "../src/features/stays/search-stays.ts";

const valid = {
  max: 300,
  categories: ["cabin"],
  amenities: [],
  pets: false,
  excludedCategories: [],
  excludedAmenities: [],
  noPets: true,
  q: "quiet",
};

test("everything the app can send passes the server's schema", () => {
  for (const sentence of [
    "",
    "cabin, no pets, under three hundred",
    "quiet pet friendly cabin with a hot tub under $300",
    "villa not in the city around 250 dollars",
    "beach house without a pool",
    "cozy fireplace",
  ]) {
    const { params } = buildSearchRequest(parseQuery(sentence));
    assert.equal(searchBodySchema.safeParse({ params }).success, true, sentence);
  }
});

test("the server turns away anything else", () => {
  const rejects = (body, why) => assert.equal(searchBodySchema.safeParse(body).success, false, why);
  assert.equal(searchBodySchema.safeParse({ params: valid }).success, true);
  rejects({ params: { ...valid, extra: 1 } }, "extra key in params");
  rejects({ params: valid, query: "*[_type == 'property']" }, "a client-supplied query");
  rejects({ params: { ...valid, categories: ["castle"] } }, "unknown category");
  rejects({ params: { ...valid, amenities: ["sauna"] } }, "unknown amenity");
  rejects({ params: { ...valid, max: -5 } }, "negative price");
  rejects({ params: { ...valid, max: "300" } }, "price as text");
  rejects({ params: { ...valid, q: "x".repeat(301) } }, "text over 300 characters");
  rejects({ params: { ...valid, noPets: "yes" } }, "boolean as text");
  rejects({}, "no params");
  rejects(null, "no body");
});
