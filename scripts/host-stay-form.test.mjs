// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-stay-form.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { blankStayForm, exampleStayCost, stayFormFromView, toStayRequest, toggleAmenity } from "../src/features/host/stay-form.ts";
import {
  BOUNDS as CLIENT_BOUNDS,
  MAX_PHOTOS as CLIENT_MAX_PHOTOS,
  STAY_AMENITIES as CLIENT_AMENITIES,
  STAY_CATEGORIES as CLIENT_CATEGORIES,
} from "../src/features/host/stay-consts.ts";
import {
  BOUNDS as SERVER_BOUNDS,
  MAX_PHOTOS as SERVER_MAX_PHOTOS,
  STAY_AMENITIES as SERVER_AMENITIES,
  STAY_CATEGORIES as SERVER_CATEGORIES,
} from "../src/features/host/server/host-stay-rules.ts";

function completeForm(overrides = {}) {
  return {
    ...blankStayForm(),
    title: "Lakeside A-Frame Cabin",
    category: "cabin",
    city: "Lake Tahoe",
    region: "California",
    country: "United States",
    latitude: "39.0968",
    longitude: "-120.0324",
    nightlyPrice: "240",
    cleaningFee: "60",
    minNights: "2",
    images: [{ assetId: "image-abcdefghijklmnopqrstuvwx-1600x1200-jpg", alt: "A cabin by the lake" }],
    ...overrides,
  };
}

test("client constants match the server allow-list", () => {
  assert.deepEqual([...CLIENT_CATEGORIES], [...SERVER_CATEGORIES]);
  assert.deepEqual([...CLIENT_AMENITIES].sort(), [...SERVER_AMENITIES].sort());
  assert.equal(CLIENT_MAX_PHOTOS, SERVER_MAX_PHOTOS);
  assert.deepEqual(CLIENT_BOUNDS, SERVER_BOUNDS);
});

test("a complete form becomes exactly the server request keys", () => {
  const built = toStayRequest(completeForm());
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.deepEqual(Object.keys(built.request).sort(), [
    "amenities",
    "baths",
    "bedrooms",
    "beds",
    "category",
    "city",
    "cleaningFee",
    "country",
    "images",
    "location",
    "maxGuests",
    "minNights",
    "nightlyPrice",
    "petsAllowed",
    "region",
    "title",
  ]);
  assert.deepEqual(built.request.location, { latitude: 39.0968, longitude: -120.0324 });
  assert.equal(built.request.title, "Lakeside A-Frame Cabin");
  assert.equal(built.request.nightlyPrice, 240);
});

test("missing required fields block the save with one error each", () => {
  const built = toStayRequest(blankStayForm());
  assert.equal(built.ok, false);
  if (built.ok) return;
  assert.ok(built.errors.title);
  assert.ok(built.errors.category);
  assert.ok(built.errors.city);
  assert.ok(built.errors.location);
  assert.ok(built.errors.nightlyPrice);
});

test("a photo without alt text is a save error, but no photos is a publish check", () => {
  const noAlt = toStayRequest(completeForm({ images: [{ assetId: "image-abcdefghijklmnopqrstuvwx-1600x1200-jpg", alt: "  " }] }));
  assert.equal(noAlt.ok, false);
  if (!noAlt.ok) assert.ok(noAlt.errors.images);

  const noPhotos = toStayRequest(completeForm({ images: [] }));
  assert.equal(noPhotos.ok, true, "an empty photo list is accepted and flagged by the server as no_photos");
});

test("a price outside the publish range still builds (the server reports it)", () => {
  const built = toStayRequest(completeForm({ nightlyPrice: "5" }));
  assert.equal(built.ok, true);
  if (built.ok) assert.equal(built.request.nightlyPrice, 5);
});

test("duplicate amenities collapse to one", () => {
  const built = toStayRequest(completeForm({ amenities: ["wifi", "wifi", "pool"] }));
  assert.equal(built.ok, true);
  if (built.ok) assert.deepEqual(built.request.amenities.sort(), ["pool", "wifi"]);
});

test("stayFormFromView round-trips the editable fields and drops unknown amenities", () => {
  const form = stayFormFromView({
    id: "property-a",
    title: "Harbor Loft",
    category: "city",
    city: "Portland",
    region: "Oregon",
    country: "United States",
    location: { latitude: 45.5, longitude: -122.6 },
    nightlyPrice: 150,
    cleaningFee: 40,
    minNights: 2,
    amenities: ["wifi", "not-a-real-amenity"],
    petsAllowed: true,
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    baths: 1.5,
    images: [{ assetId: "image-abcdefghijklmnopqrstuvwx-1600x1200-jpg", alt: "Loft window" }],
  });
  assert.equal(form.title, "Harbor Loft");
  assert.equal(form.latitude, "45.5");
  assert.equal(form.category, "city");
  assert.deepEqual(form.amenities, ["wifi"]);
  assert.equal(form.baths, 1.5);
  assert.equal(form.images[0].alt, "Loft window");
});

test("exampleStayCost multiplies nights by price and adds the cleaning fee", () => {
  assert.deepEqual(exampleStayCost(completeForm()), { nights: 2, total: 2 * 240 + 60 });
  assert.equal(exampleStayCost(completeForm({ nightlyPrice: "" })), null);
});

test("toggleAmenity adds then removes", () => {
  const once = toggleAmenity([], "wifi");
  assert.deepEqual(once, ["wifi"]);
  assert.deepEqual(toggleAmenity(once, "wifi"), []);
});
