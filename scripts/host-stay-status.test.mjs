// node --import ./scripts/register-ts-resolver.mjs --test scripts/host-stay-status.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  describeIssue,
  fieldErrorsFrom,
  saveButtonTitle,
  saveErrorMessage,
  saveNote,
  sectionForField,
  statusBanner,
} from "../src/features/host/stay-status.ts";
import { BOUNDS } from "../src/features/host/stay-consts.ts";

test("every issue code maps to a sentence and a section", () => {
  const codes = [
    "title_missing",
    "category_invalid",
    "price_out_of_range",
    "cleaning_fee_out_of_range",
    "no_photos",
    "too_many_photos",
    "photo_alt_missing",
    "location_invalid",
    "amenity_invalid",
    "copy_failed",
    "publish_failed",
  ];
  for (const code of codes) {
    const copy = describeIssue({ code });
    assert.ok(copy.message.length > 0, `${code} has a message`);
    assert.ok(copy.section.length > 0, `${code} has a section`);
  }
  assert.equal(describeIssue({ code: "price_out_of_range" }).section, "price");
  assert.equal(describeIssue({ code: "location_invalid" }).section, "place");
  assert.equal(describeIssue({ code: "no_photos" }).section, "photos");
});

test("a fields_incomplete issue names the field and its section", () => {
  const copy = describeIssue({ code: "fields_incomplete", field: "city" });
  assert.match(copy.message, /city/i);
  assert.equal(copy.section, "place");
});

test("sectionForField groups fields by form section", () => {
  assert.equal(sectionForField("title"), "basics");
  assert.equal(sectionForField("nightlyPrice"), "price");
  assert.equal(sectionForField("images"), "photos");
  assert.equal(sectionForField("maxGuests"), "guests");
});

test("fieldErrorsFrom keeps the first sentence per field", () => {
  const errors = fieldErrorsFrom([
    { code: "fields_incomplete", field: "city" },
    { code: "location_invalid" },
  ]);
  assert.ok(errors.city);
  assert.equal(Object.keys(errors).length, 1);
});

test("status banners cover each status and distinguish a live needs-changes stay", () => {
  assert.equal(statusBanner("live", 0, true)?.kind, "success");
  assert.equal(statusBanner("publishing", 0, false)?.kind, "info");
  assert.equal(statusBanner("paused", 0, false)?.kind, "neutral");
  const draft = statusBanner("needs_changes", 2, false);
  const live = statusBanner("needs_changes", 2, true);
  assert.equal(draft?.kind, "warning");
  assert.match(draft?.body ?? "", /not live yet/);
  assert.match(live?.body ?? "", /unchanged/);
});

test("the save button title follows the status", () => {
  assert.equal(saveButtonTitle("new"), "Save and publish");
  assert.equal(saveButtonTitle("publishing"), "Publishing…");
  assert.equal(saveButtonTitle("needs_changes"), "Save and try again");
  assert.equal(saveButtonTitle("live"), "Save changes");
  assert.equal(saveButtonTitle("paused"), "Save changes");
});

test("the save note says when an edit goes live at once", () => {
  assert.match(saveNote(true), /right away/);
  assert.match(saveNote(false), /checks pass/);
});

test("the price sentence uses the real bounds and the alt-text sentence says every photo", () => {
  const price = describeIssue({ code: "price_out_of_range" }).message;
  assert.ok(price.includes(`$${BOUNDS.nightlyPrice.min}`), price);
  assert.ok(price.includes(BOUNDS.nightlyPrice.max.toLocaleString("en-US")), price);
  assert.match(describeIssue({ code: "photo_alt_missing" }).message, /every photo/);
});

test("failed save codes get a specific sentence, pause-with-bookings included", () => {
  assert.match(saveErrorMessage("paused_with_bookings"), /upcoming booking/);
  assert.match(saveErrorMessage("already_live"), /already live/);
  assert.match(saveErrorMessage("not_live"), /not live/);
  assert.match(saveErrorMessage("network"), /connection/);
  assert.match(saveErrorMessage("host_missing"), /Loom Stay team/);
  assert.doesNotMatch(saveErrorMessage("host_missing"), /try again/i);
  assert.match(saveErrorMessage("whatever"), /try again/i);
});
