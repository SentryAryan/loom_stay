// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-stay-server.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HOST_OWNED_STAY_RAW_QUERY,
  HOST_OWNED_STAYS_RAW_QUERY,
  IMAGE_ASSETS_QUERY,
  updateStaySchema,
} from "../src/features/host/server/host-stay-rules.ts";
import { ApiError } from "../src/features/stays/server/api-guard.ts";
import { createStay, getStay, listStayStatuses, pauseStay, resumeStay, updateStay, uploadStayImage } from "../src/features/host/server/host-stay-server.ts";

const ASSET = "image-0a1b2c3d4e5f60718293a4b5c6d7e8f901234567-1600x900-jpg";
const OTHER_ASSET = "image-ffffffffffffffffffffffffffffffffffffffff-800x600-png";
const NOW = Date.parse("2026-12-08T12:00:00Z");

const goodCopy = {
  summary: "A quiet two-bedroom cabin with a hot tub.",
  description: "Sleeps up to 4 guests across 2 bedrooms. Soak in the hot tub after a day by the lake. Pets are welcome and Wi-Fi is included.",
  highlights: ["Hot tub", "Wi-Fi", "Pet friendly", "2 bedrooms"],
};

const request = (patch = {}) => ({
  title: "Quiet Cabin by the Lake",
  category: "cabin",
  amenities: ["hot-tub", "wifi"],
  petsAllowed: true,
  maxGuests: 4,
  bedrooms: 2,
  beds: 3,
  baths: 1.5,
  city: "Lake Arrowhead",
  region: "California",
  country: "United States",
  location: { latitude: 34.25, longitude: -117.19 },
  nightlyPrice: 180,
  cleaningFee: 40,
  minNights: 2,
  images: [{ assetId: ASSET, alt: "Cabin and lake at dusk" }],
  ...patch,
});

// An in-memory Sanity: documents by id, ownership by host ref -> host.clerkOrgId, transactions that
// apply all mutations or none, and Agent Actions that return scripted copy.
function fakeSanity({ copy = [goodCopy], claims = { claims: [] }, failMutate = () => false, upcoming = false, duringGenerate = null } = {}) {
  const docs = new Map();
  docs.set("host-org_mine", { _id: "host-org_mine", _type: "host", clerkOrgId: "org_mine" });
  docs.set("host-org_other", { _id: "host-org_other", _type: "host", clerkOrgId: "org_other" });
  // A seeded host the Loom Stay team linked to a company by hand: its id is not `host-<orgId>`.
  docs.set("host-sarah", { _id: "host-sarah", _type: "host", clerkOrgId: "org_linked" });
  const assets = new Set([ASSET, OTHER_ASSET]);
  const log = { mutations: [], generations: 0, claimChecks: 0, queries: [] };
  let generated = 0;
  let revCounter = 0;

  const ownedBy = (orgId) => [...docs.values()].filter((d) => d._type === "property" && docs.get(d.host?._ref)?.clerkOrgId === orgId);
  const withHostId = (d) => ({ ...d, hostId: d.host?._ref });

  const writer = {
    async query(query, params = {}) {
      log.queries.push({ query, params });
      if (query === HOST_OWNED_STAYS_RAW_QUERY) return ownedBy(params.orgId).map(withHostId);
      if (query === HOST_OWNED_STAY_RAW_QUERY) return ownedBy(params.orgId).filter((d) => d._id === params.id || d._id === params.draftId).map(withHostId);
      if (query === IMAGE_ASSETS_QUERY) return params.ids.filter((id) => assets.has(id)).length;
      if (query.includes('_type == "host"')) {
        // Like the real query: the ids of every published host linked to the org, sorted.
        // Only constructs plain GROQ (`order(_id asc)`), which the live query was checked against.
        assert.match(query, /\| order\(_id asc\)\._id$/, "host lookup must stay a GROQ shape that parses");
        return [...docs.values()].filter((d) => d._type === "host" && d.clerkOrgId === params.orgId).map((d) => d._id).sort();
      }
      throw new Error(`unexpected query ${query}`);
    },
    async mutate(mutations) {
      log.mutations.push(mutations);
      if (failMutate(mutations, log.mutations.length)) throw new Error("mutate failed");
      // Like Sanity: all or none; a stale `ifRevisionID`, a `create` of an existing id, or a patch of a
      // missing document fails the whole transaction with a conflict.
      const conflict = () => new ApiError(409, "conflict");
      const next = new Map(docs);
      const revisions = {};
      const stamp = (doc) => {
        const written = { ...doc, _rev: `rev-${++revCounter}`, _updatedAt: new Date(NOW).toISOString() };
        next.set(doc._id, written);
        revisions[doc._id] = written._rev;
      };
      for (const m of mutations) {
        if (m.createOrReplace) stamp(m.createOrReplace);
        else if (m.create) {
          if (next.has(m.create._id)) throw conflict();
          stamp(m.create);
        } else if (m.createIfNotExists) next.has(m.createIfNotExists._id) || stamp(m.createIfNotExists);
        else if (m.patch) {
          const doc = next.get(m.patch.id);
          if (!doc || (m.patch.ifRevisionID && doc._rev !== m.patch.ifRevisionID)) throw conflict();
          const patched = { ...doc, ...m.patch.set };
          for (const key of m.patch.unset ?? []) delete patched[key];
          stamp(patched);
        } else if (m.delete) next.delete(m.delete.id);
        else throw new Error("unsupported mutation");
      }
      docs.clear();
      for (const [k, v] of next) docs.set(k, v);
      return { revisions };
    },
    async uploadImage(bytes, contentType, filename) {
      log.uploaded = { size: bytes.byteLength, contentType, filename };
      return ASSET;
    },
    copyActions: () => ({
      async generate() {
        log.generations++;
        if (duringGenerate) await duringGenerate();
        return copy[Math.min(generated++, copy.length - 1)];
      },
      async claimCheck() {
        log.claimChecks++;
        return claims;
      },
    }),
  };
  const deps = { writer, hasUpcomingBookings: async () => upcoming, now: () => NOW, newId: () => "property-00000000-1111-2222-3333-444444444444" };
  return { docs, log, deps };
}

const ID = "property-00000000-1111-2222-3333-444444444444";

test("a new stay that passes every check is published in one transaction with generated copy, and the draft is gone", async () => {
  const { docs, log, deps } = fakeSanity();
  const result = await createStay("org_mine", request(), deps);

  assert.deepEqual([result.status, result.isLive, result.issues], ["live", true, []]);
  const published = docs.get(ID);
  assert.equal(published.summary, goodCopy.summary);
  assert.deepEqual(published.host, { _type: "reference", _ref: "host-org_mine" });
  assert.equal(published.rating, 0);
  assert.equal(published.reviewCount, 0);
  assert.equal(docs.has(`drafts.${ID}`), false);
  assert.equal(log.generations, 1);
  // The only mutation that created the published document also deleted the draft.
  const publishTx = log.mutations.at(-1);
  assert.deepEqual(publishTx.map((m) => Object.keys(m)[0]), ["create", "patch", "delete"]);
  assert.equal(publishTx[0].create._id, ID);
  assert.equal(publishTx[1].patch.id, `drafts.${ID}`);
  assert.ok(publishTx[1].patch.ifRevisionID, "the draft is guarded on the revision this request wrote");
});

test("the draft is written before generation, without copy", async () => {
  const { log, deps } = fakeSanity();
  await createStay("org_mine", request(), deps);
  const draftWrite = log.mutations[0][0].create;
  assert.equal(draftWrite._id, `drafts.${ID}`);
  assert.equal("summary" in draftWrite, false);
});

test("a failing field check keeps the stay a draft, reports the reason, and spends no generation", async () => {
  const { docs, log, deps } = fakeSanity();
  const result = await createStay("org_mine", request({ nightlyPrice: 1, images: [] }), deps);
  assert.equal(result.status, "needs_changes");
  assert.deepEqual(result.issues.map((i) => i.code).sort(), ["no_photos", "price_out_of_range"]);
  assert.equal(docs.has(ID), false, "never visible to guests");
  assert.equal(docs.has(`drafts.${ID}`), true);
  assert.equal(log.generations, 0);
});

test("copy that fails the claim check never publishes", async () => {
  const { docs, deps } = fakeSanity({ claims: { claims: [{ text: "sauna", supportedBy: null }] } });
  const result = await createStay("org_mine", request(), deps);
  assert.deepEqual([result.status, result.issues], ["needs_changes", [{ code: "copy_failed" }]]);
  assert.equal(docs.has(ID), false);
  assert.equal("summary" in docs.get(`drafts.${ID}`), false, "no unchecked copy is kept on the draft");
});

test("a generation that throws leaves a draft and no half-published stay", async () => {
  const { docs, deps } = fakeSanity();
  deps.writer.copyActions = () => ({ generate: async () => { throw new Error("down"); }, claimCheck: async () => ({}) });
  const result = await createStay("org_mine", request(), deps);
  assert.deepEqual([result.status, result.issues], ["needs_changes", [{ code: "copy_failed" }]]);
  assert.equal(docs.has(ID), false);
});

test("a company with no host document is refused before anything is written", async () => {
  const { log, deps } = fakeSanity();
  await assert.rejects(() => createStay("org_nohost", request(), deps), (e) => e.status === 409 && e.message === "host_missing");
  assert.equal(log.mutations.length, 0);
});

test("a company linked to a seeded host by hand can create a stay owned through that host", async () => {
  const { docs, deps } = fakeSanity();
  const result = await createStay("org_linked", request(), deps);
  assert.equal(result.status, "live");
  const stay = [...docs.values()].find((d) => d._type === "property" && !d._id.startsWith("drafts."));
  assert.equal(stay.host._ref, "host-sarah");
  assert.equal((await listStayStatuses("org_linked", deps)).length, 1);
});

test("photos that are not Sanity image assets are refused before anything is written", async () => {
  const { log, deps } = fakeSanity();
  const unknown = "image-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee-10x10-jpg";
  await assert.rejects(() => createStay("org_mine", request({ images: [{ assetId: unknown, alt: "x" }] }), deps), (e) => e.status === 400);
  assert.equal(log.mutations.length, 0);
});

async function liveStay() {
  const sanity = fakeSanity();
  await createStay("org_mine", request(), sanity.deps);
  sanity.log.generations = 0;
  sanity.log.claimChecks = 0;
  sanity.log.mutations.length = 0;
  return sanity;
}

test("an edit of price, minimum nights or photos publishes after the field checks alone: no model call", async () => {
  const { docs, log, deps } = await liveStay();
  const result = await updateStay("org_mine", ID, { nightlyPrice: 220, minNights: 3, images: [{ assetId: OTHER_ASSET, alt: "Deck" }] }, deps);
  assert.equal(result.status, "live");
  assert.equal(docs.get(ID).nightlyPrice, 220);
  assert.equal(docs.get(ID).summary, goodCopy.summary, "copy untouched");
  assert.equal(log.generations + log.claimChecks, 0);
  assert.equal(docs.has(`drafts.${ID}`), false);
});

test("an edit changes only the allowed fields it names and keeps server-set fields", async () => {
  const { docs, deps } = await liveStay();
  await updateStay("org_mine", ID, { title: "Quiet Cabin by the Lake" }, deps);
  const doc = docs.get(ID);
  assert.deepEqual(doc.host, { _type: "reference", _ref: "host-org_mine" });
  assert.equal(doc.cancellationPolicy._ref, "policy-cancel-moderate");
  assert.equal(doc.rating, 0);
});

test("changing a field the copy depends on regenerates the copy", async () => {
  const next = { ...goodCopy, summary: "A quiet two-bedroom cabin with a hot tub and Wi-Fi." };
  const sanity = fakeSanity({ copy: [goodCopy, next] });
  await createStay("org_mine", request(), sanity.deps);
  sanity.log.generations = 0;
  const result = await updateStay("org_mine", ID, { amenities: ["hot-tub", "wifi", "fireplace"] }, sanity.deps);
  assert.equal(result.status, "live");
  assert.equal(sanity.log.generations, 1);
});

test("a failing edit leaves the previous live version untouched and says what to fix", async () => {
  const { docs, deps } = await liveStay();
  const result = await updateStay("org_mine", ID, { nightlyPrice: 99999 }, deps);
  assert.deepEqual([result.status, result.isLive], ["needs_changes", true]);
  assert.equal(result.issues[0].code, "price_out_of_range");
  assert.equal(docs.get(ID).nightlyPrice, 180, "guests still see the old price");
  assert.equal(docs.get(`drafts.${ID}`).nightlyPrice, 99999);
});

test("a failed generation on an edit leaves the live version untouched", async () => {
  const sanity = await liveStay();
  sanity.deps.writer.copyActions = () => ({ generate: async () => { throw new Error("down"); }, claimCheck: async () => ({}) });
  const before = JSON.stringify(sanity.docs.get(ID));
  const result = await updateStay("org_mine", ID, { title: "A Completely Different Name" }, sanity.deps);
  assert.deepEqual([result.isLive, result.status], [true, "needs_changes"]);
  assert.equal(JSON.stringify(sanity.docs.get(ID)), before);
});

test("another company's stay is a 404 for every operation, and nothing is written", async () => {
  const { log, deps } = await liveStay();
  for (const op of [
    () => getStay("org_other", ID, deps),
    () => updateStay("org_other", ID, { nightlyPrice: 100 }, deps),
    () => pauseStay("org_other", ID, deps),
    () => resumeStay("org_other", ID, deps),
    () => uploadStayImage("org_other", { stayId: ID, bytes: new Uint8Array(1), contentType: "image/jpeg", filename: "x.jpg" }, deps),
  ]) {
    await assert.rejects(op, (e) => e.status === 404 && e.message === "not_found");
  }
  assert.equal(log.mutations.length, 0);
});

test("pausing unpublishes the stay in one transaction and keeps it as a complete draft; resuming publishes it again", async () => {
  const { docs, log, deps } = await liveStay();
  const paused = await pauseStay("org_mine", ID, deps);
  assert.deepEqual([paused.status, paused.isLive], ["paused", false]);
  assert.equal(docs.has(ID), false, "hidden from guests");
  assert.equal(docs.get(`drafts.${ID}`).summary, goodCopy.summary);
  assert.deepEqual(log.mutations.at(-1).map((m) => Object.keys(m)[0]), ["create", "patch", "delete"]);
  assert.equal(docs.get(`drafts.${ID}`).pausedByHost, true, "the pause is stored on the draft");

  log.generations = 0;
  const resumed = await resumeStay("org_mine", ID, deps);
  assert.equal(resumed.status, "live");
  assert.equal(docs.has(ID), true);
  assert.equal(docs.has(`drafts.${ID}`), false);
  assert.equal(log.generations, 0, "passing copy is reused");
});

test("pausing is refused while the stay has an upcoming booking", async () => {
  const sanity = fakeSanity({ upcoming: true });
  await createStay("org_mine", request(), sanity.deps);
  await assert.rejects(() => pauseStay("org_mine", ID, sanity.deps), (e) => e.status === 409 && e.message === "paused_with_bookings");
  assert.equal(sanity.docs.has(ID), true);
});

test("pausing a stay that is not live, or resuming one that is, is a conflict", async () => {
  const { deps } = await liveStay();
  await assert.rejects(() => resumeStay("org_mine", ID, deps), (e) => e.status === 409 && e.message === "already_live");
  await pauseStay("org_mine", ID, deps);
  await assert.rejects(() => pauseStay("org_mine", ID, deps), (e) => e.status === 409 && e.message === "not_live");
});

test("editing a paused stay keeps it paused", async () => {
  const { docs, deps } = await liveStay();
  await pauseStay("org_mine", ID, deps);
  const result = await updateStay("org_mine", ID, { nightlyPrice: 250 }, deps);
  assert.equal(result.status, "paused");
  assert.equal(docs.has(ID), false);
  assert.equal(docs.get(`drafts.${ID}`).nightlyPrice, 250);
});

test("a failed publish transaction leaves the draft and nothing live", async () => {
  const sanity = fakeSanity({ failMutate: (mutations) => mutations.some((m) => m.delete) });
  await assert.rejects(() => createStay("org_mine", request(), sanity.deps), /mutate failed/);
  assert.equal(sanity.docs.has(ID), false);
});

test("after a failed generation the stay reads needs_changes at once, not publishing", async () => {
  const sanity = fakeSanity();
  sanity.deps.writer.copyActions = () => ({ generate: async () => { throw new Error("down"); }, claimCheck: async () => ({}) });
  await createStay("org_mine", request(), sanity.deps);
  const got = await getStay("org_mine", ID, sanity.deps);
  assert.deepEqual([got.status, got.issues], ["needs_changes", [{ code: "copy_failed" }]]);
  const listed = await listStayStatuses("org_mine", sanity.deps);
  assert.equal(listed[0].status, "needs_changes");
});

test("while a save is still generating, GET reports publishing", async () => {
  let seen;
  const sanity = fakeSanity({ duringGenerate: async () => { seen = (await getStay("org_mine", ID, sanity.deps)).status; } });
  await createStay("org_mine", request(), sanity.deps);
  assert.equal(seen, "publishing");
});

test("a failed edit's mark is cleared by the next save, which can then publish", async () => {
  const sanity = await liveStay();
  const flaky = { fail: true };
  const good = sanity.deps.writer.copyActions;
  sanity.deps.writer.copyActions = () => (flaky.fail ? { generate: async () => { throw new Error("down"); }, claimCheck: async () => ({}) } : good());
  await updateStay("org_mine", ID, { title: "Another Name Entirely" }, sanity.deps);
  assert.equal(sanity.docs.get(`drafts.${ID}`).copyFailed, true);
  flaky.fail = false;
  const result = await updateStay("org_mine", ID, { title: "Another Name Entirely" }, sanity.deps);
  assert.equal(result.status, "live");
  assert.equal(sanity.docs.has(`drafts.${ID}`), false);
  assert.equal("copyFailed" in sanity.docs.get(ID), false);
});

test("a complete draft beside a live stay that did not publish reads publish_failed, not copy_failed", async () => {
  const sanity = await liveStay();
  const doc = sanity.docs.get(ID);
  sanity.docs.set(`drafts.${ID}`, { ...doc, _id: `drafts.${ID}`, _rev: "x", nightlyPrice: 200 });
  const got = await getStay("org_mine", ID, sanity.deps);
  assert.deepEqual([got.status, got.issues, got.isLive], ["needs_changes", [{ code: "publish_failed" }], true]);
});

test("GET returns the stay and its status; the list covers published stays and drafts", async () => {
  const { deps } = await liveStay();
  const one = await getStay("org_mine", ID, deps);
  assert.deepEqual([one.status, one.stay.id, one.stay.title], ["live", ID, "Quiet Cabin by the Lake"]);
  assert.equal("host" in one.stay, false);
  const list = await listStayStatuses("org_mine", deps);
  assert.equal(list.length, 1);
  assert.deepEqual(await listStayStatuses("org_other", deps), []);
});

test("photo uploads need an owned stay with room, and return the asset id and url", async () => {
  const { docs, deps } = await liveStay();
  const input = { stayId: ID, bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg", filename: "stay-photo.jpg" };
  const ok = await uploadStayImage("org_mine", input, deps);
  assert.equal(ok.assetId, ASSET);
  assert.match(ok.url, /^https:\/\/cdn\.sanity\.io\/images\//);

  docs.get(ID).images = Array.from({ length: 24 }, () => ({ alt: "a", asset: { _ref: ASSET } }));
  await assert.rejects(() => uploadStayImage("org_mine", input, deps), (e) => e.status === 409 && e.message === "too_many_photos");

  const noStay = await uploadStayImage("org_mine", { ...input, stayId: null }, deps);
  assert.equal(noStay.assetId, ASSET);
});

test("a paused stay stays paused through an invalid edit and then a valid one; only resume publishes it", async () => {
  const { docs, deps } = await liveStay();
  await pauseStay("org_mine", ID, deps);

  const bad = await updateStay("org_mine", ID, { nightlyPrice: 1 }, deps);
  assert.equal(bad.status, "needs_changes");
  assert.equal(docs.has(ID), false);
  assert.equal(docs.get(`drafts.${ID}`).pausedByHost, true, "the pause survives a failed edit");

  const good = await updateStay("org_mine", ID, { nightlyPrice: 150 }, deps);
  assert.deepEqual([good.status, good.isLive], ["paused", false]);
  assert.equal(docs.has(ID), false, "no resume call, so nothing is live");

  const resumed = await resumeStay("org_mine", ID, deps);
  assert.equal(resumed.status, "live");
  assert.equal(docs.get(ID).nightlyPrice, 150);
  assert.equal("pausedByHost" in docs.get(ID), false, "the pause intent is cleared by resuming and never published");
  assert.equal(docs.has(`drafts.${ID}`), false);
});

test("a host cannot set the pause or failure marks through an edit", async () => {
  const { docs, deps } = await liveStay();
  assert.equal(updateStaySchema.safeParse({ pausedByHost: true }).success, false, "the request schema is strict");
  assert.equal(updateStaySchema.safeParse({ copyFailed: true }).success, false);
  await updateStay("org_mine", ID, { nightlyPrice: 190, pausedByHost: true }, deps);
  assert.equal("pausedByHost" in docs.get(ID), false);
});

test("a pause that lands while an edit is generating wins: the edit fails with a conflict and the stay stays paused", async () => {
  let pause;
  const sanity = fakeSanity({ duringGenerate: async () => { if (pause) await pause(); } });
  await createStay("org_mine", request(), sanity.deps);
  pause = async () => {
    pause = null;
    await pauseStay("org_mine", ID, sanity.deps);
  };
  await assert.rejects(() => updateStay("org_mine", ID, { title: "A Different Name" }, sanity.deps), (e) => e.status === 409 && e.message === "conflict");
  assert.equal(sanity.docs.has(ID), false, "the in-flight publish did not bring the stay back");
  assert.equal(sanity.docs.get(`drafts.${ID}`).pausedByHost, true);
});

test("a second edit that lands while the first is generating is not overwritten", async () => {
  let second;
  const sanity = fakeSanity({ duringGenerate: async () => { if (second) await second(); } });
  await createStay("org_mine", request(), sanity.deps);
  second = async () => {
    second = null;
    await updateStay("org_mine", ID, { nightlyPrice: 300 }, sanity.deps);
  };
  await assert.rejects(() => updateStay("org_mine", ID, { title: "First Edit Name" }, sanity.deps), (e) => e.status === 409 && e.message === "conflict");
  assert.equal(sanity.docs.get(ID).nightlyPrice, 300, "the newer edit stays live");
  // The second edit started from the first one's draft, so it carries that change; the first request's
  // own publish is the one refused, so it cannot revert the second's price or delete its draft.
  assert.equal(sanity.docs.get(ID).title, "First Edit Name");
  assert.equal(sanity.docs.has(`drafts.${ID}`), false);
});

test("two edits that start from the same stay: the second write conflicts instead of replacing the first", async () => {
  const { deps } = await liveStay();
  // Both read the live stay with no draft, then both try to create the draft.
  const reads = deps.writer.query.bind(deps.writer);
  const slow = { ...deps, writer: { ...deps.writer, query: async (...args) => { const r = await reads(...args); await Promise.resolve(); return r; } } };
  const results = await Promise.allSettled([
    updateStay("org_mine", ID, { nightlyPrice: 210 }, slow),
    updateStay("org_mine", ID, { nightlyPrice: 220 }, slow),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const lost = results.find((r) => r.status === "rejected");
  assert.ok(lost.reason.status === 409 && lost.reason.message === "conflict");
});
