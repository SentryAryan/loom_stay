// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-stay-rules.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BOUNDS,
  buildNewStayDraft,
  canEditStays,
  checkImageUpload,
  checkStayFields,
  createStaySchema,
  deriveStatus,
  readBodyLimited,
  detectImageType,
  groupStays,
  HOST_OWNED_STAY_RAW_QUERY,
  HOST_OWNED_STAYS_RAW_QUERY,
  imageUrlFor,
  newStayId,
  pickOwnedStay,
  requireStayId,
  slugFor,
  STAY_ID,
  toSanityFields,
  toStayView,
  updateStaySchema,
} from "../src/features/host/server/host-stay-rules.ts";
import { checkCopy } from "../src/features/stays/server/stay-copy.ts";

const ASSET = "image-0a1b2c3d4e5f60718293a4b5c6d7e8f901234567-1600x900-jpg";

const validStay = () => ({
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
});

test("only admins and managers edit stays", () => {
  assert.equal(canEditStays("org:admin"), true);
  assert.equal(canEditStays("org:manager"), true);
  assert.equal(canEditStays("org:member"), false);
  assert.equal(canEditStays(""), false);
  assert.equal(canEditStays("admin"), false);
});

test("a valid stay passes the create schema", () => {
  assert.equal(createStaySchema.safeParse(validStay()).success, true);
});

test("fields outside the allow-list are refused: host, rating, policies, copy, slug, ids", () => {
  const forbidden = {
    host: { _ref: "host-org_other" },
    rating: 5,
    reviewCount: 99,
    slug: "mine",
    summary: "x",
    description: "x",
    highlights: ["x"],
    vibes: ["quiet"],
    cancellationPolicy: { _ref: "policy-cancel-flexible" },
    houseRules: { _ref: "policy-rules-relaxed" },
    checkInOut: { _ref: "policy-checkin-flex" },
    clerkOrgId: "org_other",
    _id: "property-other",
    orgId: "org_other",
  };
  for (const [key, value] of Object.entries(forbidden)) {
    assert.equal(createStaySchema.safeParse({ ...validStay(), [key]: value }).success, false, `create accepted ${key}`);
    assert.equal(updateStaySchema.safeParse({ [key]: value }).success, false, `update accepted ${key}`);
  }
});

test("field limits are enforced", () => {
  const bad = (patch) => createStaySchema.safeParse({ ...validStay(), ...patch }).success;
  assert.equal(bad({ title: "ab" }), false);
  assert.equal(bad({ title: "x".repeat(101) }), false);
  assert.equal(bad({ category: "castle" }), false);
  assert.equal(bad({ amenities: ["sauna"] }), false);
  assert.equal(bad({ amenities: ["wifi", "wifi"] }), false);
  assert.equal(bad({ maxGuests: 0 }), false);
  assert.equal(bad({ maxGuests: 31 }), false);
  assert.equal(bad({ maxGuests: 2.5 }), false);
  assert.equal(bad({ baths: 0.25 }), false);
  assert.equal(bad({ minNights: 61 }), false);
  assert.equal(bad({ nightlyPrice: -5 }), false);
  assert.equal(bad({ nightlyPrice: Number.POSITIVE_INFINITY }), false);
  assert.equal(bad({ location: { latitude: 91, longitude: 0 } }), false);
  assert.equal(bad({ location: { latitude: 0, longitude: 181 } }), false);
  assert.equal(bad({ images: Array.from({ length: 25 }, () => ({ assetId: ASSET, alt: "a" })) }), false);
  assert.equal(bad({ images: [{ assetId: "image-short", alt: "a" }] }), false);
  assert.equal(bad({ images: [{ assetId: ASSET, alt: "" }] }), false);
  assert.equal(bad({ images: [{ assetId: ASSET, alt: "a", extra: 1 }] }), false);
});

test("an update takes any subset of allowed fields but not an empty one", () => {
  assert.equal(updateStaySchema.safeParse({ nightlyPrice: 200 }).success, true);
  assert.equal(updateStaySchema.safeParse({ title: "New title here", minNights: 3 }).success, true);
  assert.equal(updateStaySchema.safeParse({}).success, false);
});

test("price bounds are publish checks that name the field", () => {
  const doc = { ...validStay(), location: { lat: 34, lng: -117 }, images: [{ alt: "a", asset: { _ref: ASSET } }] };
  assert.deepEqual(checkStayFields(doc), []);
  assert.deepEqual(checkStayFields({ ...doc, nightlyPrice: BOUNDS.nightlyPrice.min - 1 }), [{ code: "price_out_of_range", field: "nightlyPrice" }]);
  assert.deepEqual(checkStayFields({ ...doc, nightlyPrice: BOUNDS.nightlyPrice.max + 1 }), [{ code: "price_out_of_range", field: "nightlyPrice" }]);
  assert.deepEqual(checkStayFields({ ...doc, cleaningFee: BOUNDS.cleaningFee.max + 1 }), [{ code: "cleaning_fee_out_of_range", field: "cleaningFee" }]);
});

test("a stay needs a photo with alt text and at most 24", () => {
  const base = { ...validStay(), location: { lat: 34, lng: -117 } };
  const photo = { alt: "a", asset: { _ref: ASSET } };
  assert.deepEqual(checkStayFields({ ...base, images: [] }), [{ code: "no_photos", field: "images" }]);
  assert.deepEqual(checkStayFields({ ...base, images: [{ asset: { _ref: ASSET }, alt: "  " }] }), [{ code: "photo_alt_missing", field: "images" }]);
  assert.deepEqual(checkStayFields({ ...base, images: Array.from({ length: 25 }, () => photo) }), [{ code: "too_many_photos", field: "images" }]);
  assert.deepEqual(checkStayFields({ ...base, images: Array.from({ length: 24 }, () => photo) }), []);
});

test("a location outside latitude and longitude, or missing, is refused", () => {
  const base = { ...validStay(), images: [{ alt: "a", asset: { _ref: ASSET } }] };
  assert.deepEqual(checkStayFields({ ...base, location: { lat: 95, lng: 0 } }), [{ code: "location_invalid", field: "location" }]);
  assert.deepEqual(checkStayFields({ ...base, location: undefined }), [{ code: "location_invalid", field: "location" }]);
});

test("a missing required field is named", () => {
  const doc = { ...validStay(), location: { lat: 34, lng: -117 }, images: [{ alt: "a", asset: { _ref: ASSET } }] };
  delete doc.city;
  assert.deepEqual(checkStayFields(doc), [{ code: "fields_incomplete", field: "city" }]);
});

test("mapping writes only allowed fields, as a geopoint and keyed image references", () => {
  const fields = toSanityFields(validStay());
  assert.deepEqual(fields.location, { _type: "geopoint", lat: 34.25, lng: -117.19 });
  assert.equal(fields.images[0].asset._ref, ASSET);
  assert.equal(fields.images[0]._type, "image");
  assert.equal(typeof fields.images[0]._key, "string");
  assert.deepEqual(toSanityFields({ nightlyPrice: 200 }), { nightlyPrice: 200 });
  for (const key of ["host", "rating", "reviewCount", "slug", "summary", "cancellationPolicy"]) assert.equal(key in fields, false);
});

test("a new draft gets the company's own host, rating 0, reviews 0 and the standard policies from the server", () => {
  const id = newStayId("0b1c2d3e-aaaa-bbbb-cccc-1234567890ab");
  const draft = buildNewStayDraft({ id, orgId: "org_mine", request: validStay() });
  assert.equal(draft._id, `drafts.${id}`);
  assert.equal(draft._type, "property");
  assert.deepEqual(draft.host, { _type: "reference", _ref: "host-org_mine" });
  assert.equal(draft.rating, 0);
  assert.equal(draft.reviewCount, 0);
  assert.equal(draft.cancellationPolicy._ref, "policy-cancel-moderate");
  assert.equal(draft.houseRules._ref, "policy-rules-standard");
  assert.equal(draft.checkInOut._ref, "policy-checkin-afternoon");
  assert.match(draft.slug.current, /^quiet-cabin-by-the-lake-0b1c2d3e$/);
  assert.equal("summary" in draft, false);
});

test("generated ids and slugs are safe", () => {
  assert.match(newStayId(), STAY_ID);
  assert.equal(slugFor("Café Ünïcode! ¡Hola!", "property-abcdef123456"), "cafe-unicode-hola-abcdef12");
  assert.equal(slugFor("!!!", "property-abcdef123456"), "stay-abcdef12");
  assert.equal(requireStayId("property-a-b"), "property-a-b");
  for (const bad of ["drafts.property-a", "property-A", "x", "property-", "property-a b"]) {
    assert.throws(() => requireStayId(bad), (error) => error.status === 404, bad);
  }
});

test("ownership queries use params, drafts included, and match the host's published clerkOrgId", () => {
  for (const query of [HOST_OWNED_STAYS_RAW_QUERY, HOST_OWNED_STAY_RAW_QUERY]) {
    assert.match(query, /clerkOrgId == \$orgId/);
    assert.match(query, /!\(_id in path\("drafts\.\*\*"\)\)/);
    assert.equal(/org_/.test(query), false);
  }
  assert.match(HOST_OWNED_STAY_RAW_QUERY, /_id in \[\$id, \$draftId\]/);
});

test("a stay the company does not own is answered 404, like a missing one", () => {
  const docs = [{ _id: "property-mine" }, { _id: "drafts.property-mine" }];
  assert.equal(pickOwnedStay(docs, "property-mine").draft._id, "drafts.property-mine");
  assert.throws(() => pickOwnedStay(docs, "property-theirs"), (error) => error.status === 404 && error.message === "not_found");
  assert.throws(() => pickOwnedStay([], "property-mine"), (error) => error.status === 404);
});

test("documents group into published and draft per stay", () => {
  const pairs = groupStays([{ _id: "property-a" }, { _id: "drafts.property-a" }, { _id: "drafts.property-b" }]);
  assert.deepEqual(pairs.map((p) => [p.id, !!p.published, !!p.draft]), [["property-a", true, true], ["property-b", false, true]]);
});

const goodCopy = {
  summary: "A quiet two-bedroom cabin with a hot tub.",
  description: "Sleeps up to 4 guests across 2 bedrooms. Soak in the hot tub after a day by the lake. Pets are welcome and Wi-Fi is included.",
  highlights: ["Hot tub", "Wi-Fi", "Pet friendly", "2 bedrooms"],
};
const complete = (extra = {}) => ({
  ...validStay(),
  _id: "drafts.property-a",
  location: { lat: 34, lng: -117 },
  images: [{ alt: "a", asset: { _ref: ASSET } }],
  ...extra,
});

test("the golden copy fixture passes the deterministic check (guards the status tests)", () => {
  assert.equal(checkCopy({ ...validStay() }, goodCopy).ok, true);
});

test("status: live, paused, needs_changes, publishing", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  assert.equal(deriveStatus({ published: { _id: "property-a" }, draft: null }, now).status, "live");

  const paused = deriveStatus({ published: null, draft: complete({ ...goodCopy, pausedByHost: true }) }, now);
  assert.deepEqual([paused.status, paused.isLive], ["paused", false]);

  // Complete and passing but not paused by the host: a publish that did not go through.
  const unpublished = deriveStatus({ published: null, draft: complete({ ...goodCopy }) }, now);
  assert.deepEqual([unpublished.status, unpublished.issues], ["needs_changes", [{ code: "publish_failed" }]]);

  const marked = deriveStatus({ published: null, draft: complete({ _updatedAt: "2026-12-08T11:59:30Z", copyFailed: true }) }, now);
  assert.deepEqual([marked.status, marked.issues], ["needs_changes", [{ code: "copy_failed" }]], "a marked failure is not publishing, whatever the window");

  const fields = deriveStatus({ published: null, draft: complete({ nightlyPrice: 1 }) }, now);
  assert.deepEqual([fields.status, fields.issues[0].code], ["needs_changes", "price_out_of_range"]);

  const fresh = deriveStatus({ published: null, draft: complete({ _updatedAt: "2026-12-08T11:59:30Z" }) }, now);
  assert.equal(fresh.status, "publishing");

  const stale = deriveStatus({ published: null, draft: complete({ _updatedAt: "2026-12-08T11:50:00Z" }) }, now);
  assert.deepEqual([stale.status, stale.issues], ["needs_changes", [{ code: "copy_failed" }]]);

  const liveWithBadDraft = deriveStatus({ published: { _id: "property-a" }, draft: complete({ nightlyPrice: 1 }) }, now);
  assert.deepEqual([liveWithBadDraft.status, liveWithBadDraft.isLive], ["needs_changes", true]);
});

test("the host reads a stay in a fixed shape, never the raw document", () => {
  const view = toStayView("property-a", { ...complete(), host: { _ref: "x" }, policy: "secret", summary: "s" });
  assert.equal("host" in view, false);
  assert.equal("summary" in view, false);
  assert.deepEqual(view.location, { latitude: 34, longitude: -117 });
  assert.deepEqual(view.images, [{ assetId: ASSET, alt: "a" }]);
});

test("photos: the real format must match the declared one, and size is capped", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
  assert.deepEqual([detectImageType(jpeg), detectImageType(png), detectImageType(webp)], ["image/jpeg", "image/png", "image/webp"]);
  assert.equal(checkImageUpload({ contentType: "image/jpeg", bytes: jpeg }), "image/jpeg");
  assert.equal(checkImageUpload({ contentType: "image/png; charset=binary", bytes: png }), "image/png");
  assert.throws(() => checkImageUpload({ contentType: "image/png", bytes: jpeg }), (e) => e.status === 415);
  assert.throws(() => checkImageUpload({ contentType: "image/gif", bytes: jpeg }), (e) => e.status === 415);
  assert.throws(() => checkImageUpload({ contentType: null, bytes: jpeg }), (e) => e.status === 415);
  assert.throws(() => checkImageUpload({ contentType: "image/jpeg", bytes: new Uint8Array(10) }), (e) => e.status === 415);
  assert.throws(() => checkImageUpload({ contentType: "image/jpeg", bytes: new Uint8Array(0) }), (e) => e.status === 400);
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(jpeg);
  assert.throws(() => checkImageUpload({ contentType: "image/jpeg", bytes: big }), (e) => e.status === 413);
  const edge = new Uint8Array(10 * 1024 * 1024);
  edge.set(jpeg);
  assert.equal(checkImageUpload({ contentType: "image/jpeg", bytes: edge }), "image/jpeg");
});

test("an asset id becomes a CDN url, and nonsense becomes null", () => {
  assert.equal(imageUrlFor(ASSET, "proj", "production"), "https://cdn.sanity.io/images/proj/production/0a1b2c3d4e5f60718293a4b5c6d7e8f901234567-1600x900.jpg");
  assert.equal(imageUrlFor("file-abc", "p", "d"), null);
});

test("a body is read into bytes, and refused as soon as it passes the limit even with no Content-Length", async () => {
  const stream = (chunks) => new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(chunk); c.close(); } });
  assert.deepEqual([...(await readBodyLimited(stream([new Uint8Array([1, 2]), new Uint8Array([3])]), 10))], [1, 2, 3]);
  assert.equal((await readBodyLimited(null, 10)).byteLength, 0);

  let pulled = 0;
  let cancelled = false;
  const endless = new ReadableStream({
    pull(c) { pulled++; c.enqueue(new Uint8Array(4)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(() => readBodyLimited(endless, 10), (e) => e.status === 413 && e.message === "image_too_large");
  assert.equal(cancelled, true, "the stream is cancelled, not drained");
  assert.ok(pulled < 10, `stopped reading after ${pulled} chunks`);
  assert.equal((await readBodyLimited(stream([new Uint8Array(10)]), 10)).byteLength, 10, "exactly the limit is fine");
});

test("repeated photos collapse to one and every image key is unique", () => {
  const fields = toSanityFields({ images: [{ assetId: ASSET, alt: "a" }, { assetId: ASSET, alt: "b" }] });
  assert.equal(fields.images.length, 1, "the same asset is kept once");
  assert.equal(fields.images[0].alt, "a", "the first entry wins");

  const two = "image-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1000x1000-png";
  // Two distinct assets whose truncated hash prefix collides must still get distinct keys.
  const keyed = toSanityFields({ images: [{ assetId: ASSET, alt: "a" }, { assetId: two, alt: "b" }] });
  assert.notEqual(keyed.images[0]._key, keyed.images[1]._key);
});
