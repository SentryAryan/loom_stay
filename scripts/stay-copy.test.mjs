// node --import ./scripts/register-ts-resolver.mjs --test scripts/stay-copy.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { checkCopy, copyDependsOnChange, factsOf, FATAL_COPY_ERROR, generateCheckedCopy } from "../src/features/stays/server/stay-copy.ts";

const facts = {
  title: "Modern Cabin with Hot Tub", category: "cabin", city: "Lake Arrowhead", region: "California", country: "United States",
  amenities: ["hot-tub", "fireplace", "lake-view", "wifi"], petsAllowed: true, maxGuests: 6, bedrooms: 3, beds: 4, baths: 2,
  nightlyPrice: 289, cleaningFee: 80, minNights: 2,
};
const good = {
  summary: "A quiet three-bedroom cabin with a hot tub and lake views.",
  description: "Sleeps up to 6 guests across 3 bedrooms. Soak in the hot tub or sit by the fireplace. Pets are welcome and Wi-Fi is included.",
  highlights: ["Hot tub", "Fireplace", "Lake views", "Pet friendly", "3 bedrooms"],
};
const bad = { ...good, description: good.description.replace("hot tub", "private pool") };

function actions({ generated, claims, onCall = () => {} }) {
  let g = 0;
  return {
    generate: async (input) => {
      onCall("generate", input);
      return generated[Math.min(g++, generated.length - 1)];
    },
    claimCheck: async (input) => {
      onCall("claimCheck", input);
      return claims;
    },
  };
}

test("the shared module still runs the deterministic check", () => {
  assert.equal(checkCopy(facts, good).ok, true);
  assert.equal(checkCopy(facts, bad).ok, false);
});

test("good copy that passes both checks is returned as passed", async () => {
  const result = await generateCheckedCopy({
    documentId: "drafts.property-x",
    facts,
    actions: actions({ generated: [good], claims: { claims: [{ text: "hot tub", supportedBy: "amenities" }] } }),
  });
  assert.equal(result.passed, true);
  assert.deepEqual(result.copy, good);
  assert.equal(result.attempts, 1);
});

test("copy the deterministic check rejects is retried with the violations as feedback, and the claim check is skipped", async () => {
  const seen = [];
  const result = await generateCheckedCopy({
    documentId: "drafts.property-x",
    facts,
    actions: actions({ generated: [bad, good], claims: { claims: [] }, onCall: (kind, input) => seen.push([kind, input.instruction]) }),
  });
  assert.equal(result.passed, true);
  assert.equal(result.attempts, 2);
  assert.equal(seen.filter(([kind]) => kind === "generate").length, 2);
  assert.equal(seen.filter(([kind]) => kind === "claimCheck").length, 1, "claim check runs only for copy that passed layer 1");
  assert.match(seen[1][1], /previous attempt was rejected/);
});

test("an unsupported claim fails the copy even when the deterministic check passes", async () => {
  const result = await generateCheckedCopy({
    documentId: "drafts.property-x",
    facts,
    maxAttempts: 2,
    actions: actions({ generated: [good], claims: { claims: [{ text: "sauna", supportedBy: null }] } }),
  });
  assert.equal(result.passed, false);
  assert.equal(result.layer, 2);
  assert.match(result.violations[0], /unsupported claim: sauna/);
  assert.equal(result.attempts, 2);
});

test("a claim check that returns no claims list fails closed", async () => {
  const result = await generateCheckedCopy({ documentId: "d", facts, maxAttempts: 1, actions: actions({ generated: [good], claims: {} }) });
  assert.equal(result.passed, false);
  assert.ok(result.violations.includes("claim check returned no claims"));
});

test("a thrown error is a failed result, except a fatal one, which stops the run", async () => {
  const failing = { generate: async () => { throw new Error("quota"); }, claimCheck: async () => ({}) };
  const result = await generateCheckedCopy({ documentId: "d", facts, actions: failing });
  assert.deepEqual([result.passed, result.layer, result.violations], [false, 0, ["error: quota"]]);

  const fatal = { generate: async () => { throw Object.assign(new Error("budget"), { name: FATAL_COPY_ERROR }); }, claimCheck: async () => ({}) };
  await assert.rejects(() => generateCheckedCopy({ documentId: "d", facts, actions: fatal }), /budget/);
});

test("only the fields the copy is written from trigger regeneration", () => {
  assert.equal(copyDependsOnChange(facts, { ...facts, nightlyPrice: 300, cleaningFee: 10, minNights: 5 }), false);
  assert.equal(copyDependsOnChange(facts, { ...facts, title: "Another title" }), true);
  assert.equal(copyDependsOnChange(facts, { ...facts, amenities: ["hot-tub"] }), true);
  assert.equal(copyDependsOnChange(facts, { ...facts, petsAllowed: false }), true);
  assert.equal(copyDependsOnChange(facts, { ...facts, maxGuests: 7 }), true);
});

test("factsOf picks only fact fields", () => {
  assert.deepEqual(factsOf({ ...facts, _id: "x", host: { _ref: "h" }, rating: 4.9, summary: "s" }), facts);
});
