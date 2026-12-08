// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-blocks.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { blockIdSchema, blockRequestSchema, checkBlockRange, MAX_BLOCK_NIGHTS } from "../src/features/host/server/host-block-rules.ts";
import { addBlock, listBlocks, removeBlock } from "../src/features/host/server/host-block-server.ts";

const TODAY = "2026-12-08";
const STAY = "property-forest-cabin";
const ORG = "org_1";
const BLOCK_ID = "6f0d6a4e-5c1b-4a9e-9d3a-0b1c2d3e4f50";

test("a block range needs real dates and check-out after check-in", () => {
  assert.equal(checkBlockRange({ checkIn: "2026-12-10", checkOut: "2026-12-12" }, TODAY), null);
  assert.equal(checkBlockRange({ checkIn: "2026-12-10", checkOut: "2026-12-10" }, TODAY), "invalid_dates");
  assert.equal(checkBlockRange({ checkIn: "2026-12-12", checkOut: "2026-12-10" }, TODAY), "invalid_dates");
  assert.equal(checkBlockRange({ checkIn: "2026-02-30", checkOut: "2026-03-02" }, TODAY), "invalid_dates");
});

test("a block may start today but not in the past, and has a length and a horizon", () => {
  assert.equal(checkBlockRange({ checkIn: TODAY, checkOut: "2026-12-09" }, TODAY), null);
  assert.equal(checkBlockRange({ checkIn: "2026-12-07", checkOut: "2026-12-09" }, TODAY), "in_the_past");
  assert.equal(checkBlockRange({ checkIn: "2026-12-10", checkOut: "2027-12-12" }, TODAY), "too_long");
  assert.equal(checkBlockRange({ checkIn: "2026-12-10", checkOut: "2027-12-10" }, TODAY), null);
  assert.equal(MAX_BLOCK_NIGHTS, 366);
  assert.equal(checkBlockRange({ checkIn: "2029-01-01", checkOut: "2029-01-03" }, TODAY), "too_far_ahead");
});

test("the request schema is strict and the block id must be a uuid", () => {
  assert.equal(blockRequestSchema.safeParse({ checkIn: "2026-12-10", checkOut: "2026-12-12" }).success, true);
  assert.equal(blockRequestSchema.safeParse({ checkIn: "2026-12-10", checkOut: "2026-12-12", extra: 1 }).success, false);
  assert.equal(blockRequestSchema.safeParse({ checkIn: "10/12/2026", checkOut: "2026-12-12" }).success, false);
  assert.equal(blockIdSchema.safeParse(BLOCK_ID).success, true);
  assert.equal(blockIdSchema.safeParse("nope").success, false);
  assert.equal(blockIdSchema.safeParse(null).success, false);
});

function fakeDeps({ owned = true, blockResult = { blockId: BLOCK_ID }, removed = true } = {}) {
  const calls = [];
  return {
    calls,
    ownsStay: async (orgId, stayId) => (calls.push(["owns", orgId, stayId]), owned),
    store: {
      listBlocks: async (stayId) => (calls.push(["list", stayId]), [{ id: BLOCK_ID, checkIn: "2026-12-20", checkOut: "2026-12-22" }]),
      blockDates: async (stayId, checkIn, checkOut) => (calls.push(["block", stayId, checkIn, checkOut]), blockResult),
      unblockDates: async (stayId, blockId) => (calls.push(["unblock", stayId, blockId]), removed),
    },
    today: () => TODAY,
  };
}

const status = async (promise) => {
  try {
    await promise;
    return 200;
  } catch (error) {
    return error.status;
  }
};

test("a stay the company does not own answers 404 on every operation and touches nothing", async () => {
  const deps = fakeDeps({ owned: false });
  assert.equal(await status(listBlocks(ORG, STAY, deps)), 404);
  assert.equal(await status(addBlock(ORG, STAY, { checkIn: "2026-12-10", checkOut: "2026-12-12" }, deps)), 404);
  assert.equal(await status(removeBlock(ORG, STAY, BLOCK_ID, deps)), 404);
  assert.deepEqual(deps.calls.filter((c) => c[0] !== "owns"), []);
});

test("a malformed stay id is a 404 before anything is read", async () => {
  const deps = fakeDeps();
  assert.equal(await status(listBlocks(ORG, "../../x", deps)), 404);
  assert.deepEqual(deps.calls, []);
});

test("blocking an owned stay returns the new block", async () => {
  const deps = fakeDeps();
  const result = await addBlock(ORG, STAY, { checkIn: "2026-12-10", checkOut: "2026-12-12" }, deps);
  assert.deepEqual(result, { ok: true, block: { id: BLOCK_ID, checkIn: "2026-12-10", checkOut: "2026-12-12" } });
  assert.deepEqual(deps.calls.at(-1), ["block", STAY, "2026-12-10", "2026-12-12"]);
});

test("blocking over a booking or live hold returns the conflicts instead of a block", async () => {
  const conflicts = [{ checkIn: "2026-12-11", checkOut: "2026-12-14", kind: "booking" }];
  const result = await addBlock(ORG, STAY, { checkIn: "2026-12-10", checkOut: "2026-12-12" }, fakeDeps({ blockResult: { conflicts } }));
  assert.deepEqual(result, { ok: false, conflicts });
});

test("a bad range is refused with the failing rule and never reaches the database", async () => {
  const deps = fakeDeps();
  const bad = async (body) => {
    try {
      await addBlock(ORG, STAY, body, deps);
    } catch (error) {
      return [error.status, error.message];
    }
    return null;
  };
  assert.deepEqual(await bad({ checkIn: "2026-12-01", checkOut: "2026-12-03" }), [400, "in_the_past"]);
  assert.deepEqual(await bad({ checkIn: "2026-12-12", checkOut: "2026-12-10" }), [400, "invalid_dates"]);
  assert.deepEqual(await bad({ checkIn: "2026-12-10" }), [400, "invalid_request"]);
  assert.deepEqual(await bad(null), [400, "invalid_request"]);
  assert.equal(deps.calls.some((c) => c[0] === "block"), false);
});

test("unblocking needs a uuid and a block that exists on this stay", async () => {
  const deps = fakeDeps();
  await removeBlock(ORG, STAY, BLOCK_ID, deps);
  assert.deepEqual(deps.calls.at(-1), ["unblock", STAY, BLOCK_ID]);
  assert.equal(await status(removeBlock(ORG, STAY, "not-a-uuid", deps)), 400);
  assert.equal(await status(removeBlock(ORG, STAY, null, deps)), 400);
  assert.equal(await status(removeBlock(ORG, STAY, BLOCK_ID, fakeDeps({ removed: false }))), 404);
});

test("listing returns the store's blocks for an owned stay", async () => {
  const deps = fakeDeps();
  const { blocks } = await listBlocks(ORG, STAY, deps);
  assert.equal(blocks.length, 1);
});
