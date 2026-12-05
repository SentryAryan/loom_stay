// node --import ./scripts/register-ts-resolver.mjs --test scripts/saved-stays.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applySaved,
  MAX_SAVED_STAYS,
  readSavedIds,
  savedStayPatchSchema,
} from "../src/features/stays/server/saved-stays-rules.ts";

test("adding a stay appends it once and never mutates the input", () => {
  const start = ["a"];
  assert.deepEqual(applySaved(start, "b", true), ["a", "b"]);
  assert.deepEqual(applySaved(["a", "b"], "a", true), ["b", "a"]);
  assert.deepEqual(start, ["a"]);
});

test("removing a stay that is not saved changes nothing", () => {
  assert.deepEqual(applySaved(["a"], "z", false), ["a"]);
  assert.deepEqual(applySaved(["a", "b"], "a", false), ["b"]);
});

test("the cap blocks a new stay but still lets a saved one be re-saved", () => {
  const full = Array.from({ length: MAX_SAVED_STAYS }, (_, index) => `s${index}`);
  assert.equal(applySaved(full, "new", true), null);
  assert.equal(applySaved(full, "s0", true)?.length, MAX_SAVED_STAYS);
});

test("stored values are read defensively", () => {
  assert.deepEqual(readSavedIds(undefined), []);
  assert.deepEqual(readSavedIds("x"), []);
  assert.deepEqual(readSavedIds(["a", 1, "", "a", "b"]), ["a", "b"]);
});

test("the patch body is strict", () => {
  assert.equal(savedStayPatchSchema.safeParse({ id: "property-x", saved: true }).success, true);
  assert.equal(savedStayPatchSchema.safeParse({ id: "", saved: true }).success, false);
  assert.equal(savedStayPatchSchema.safeParse({ id: "a", saved: "yes" }).success, false);
  assert.equal(savedStayPatchSchema.safeParse({ id: "a", saved: true, userId: "u" }).success, false);
  assert.equal(savedStayPatchSchema.safeParse({ id: "x".repeat(81), saved: true }).success, false);
});
