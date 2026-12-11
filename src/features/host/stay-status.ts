import type { StayIssue, StayStatus } from "./types";
import { BOUNDS } from "./stay-consts";

// Host-facing text for stay statuses, the checks behind them, and whether an edit goes live at once.
// Reasons the server sends are codes, never model text; these are the only sentences the host reads.
// Pure so it can be unit tested.

export interface IssueCopy {
  message: string;
  /** The form section to scroll to when the host taps the reason. */
  section: StayFormSection;
}

export type StayFormSection = "basics" | "place" | "guests" | "amenities" | "price" | "photos";

const PRICE_MIN = BOUNDS.nightlyPrice.min;
const PRICE_MAX = BOUNDS.nightlyPrice.max;

/** The sentence and section for one server issue code. `field` picks the section when it is ambiguous. */
export function describeIssue(issue: StayIssue): IssueCopy {
  switch (issue.code) {
    case "title_missing":
      return { message: "Add a title of at least 3 characters.", section: "basics" };
    case "category_invalid":
      return { message: "Choose a type of stay from the list.", section: "basics" };
    case "price_out_of_range":
      return { message: `Nightly price must be between $${PRICE_MIN} and $${PRICE_MAX.toLocaleString("en-US")}.`, section: "price" };
    case "cleaning_fee_out_of_range":
      return { message: "Cleaning fee must be between $0 and $1,000.", section: "price" };
    case "no_photos":
      return { message: "Add at least one photo.", section: "photos" };
    case "too_many_photos":
      return { message: "Remove photos until you have 24 or fewer.", section: "photos" };
    case "photo_alt_missing":
      return { message: "Add a short description to every photo.", section: "photos" };
    case "location_invalid":
      return { message: "Add a valid latitude and longitude for the stay.", section: "place" };
    case "amenity_invalid":
      return { message: "Pick at least one amenity that matches your stay.", section: "amenities" };
    case "copy_failed":
      return { message: "We couldn't publish this yet. Try again.", section: "basics" };
    case "publish_failed":
      return { message: "The save didn't finish publishing. Try again.", section: "basics" };
    case "fields_incomplete":
      return { message: incompleteMessage(issue.field), section: sectionForField(issue.field) };
    default:
      return { message: "Finish the details on this stay.", section: "basics" };
  }
}

function incompleteMessage(field: string | undefined): string {
  const name = FIELD_NAMES[field ?? ""] ?? "a required field";
  return `Add ${name}.`;
}

const FIELD_NAMES: Record<string, string> = {
  title: "a title",
  category: "a type of stay",
  city: "a city",
  region: "a region",
  country: "a country",
  maxGuests: "the guest count",
  bedrooms: "the bedroom count",
  beds: "the bed count",
  baths: "the bathroom count",
  nightlyPrice: "a nightly price",
  cleaningFee: "a cleaning fee",
  minNights: "the minimum nights",
};

/** Which form section a field belongs to, for scrolling straight there. */
export function sectionForField(field: string | undefined): StayFormSection {
  switch (field) {
    case "title":
    case "category":
      return "basics";
    case "city":
    case "region":
    case "country":
    case "location":
      return "place";
    case "maxGuests":
    case "bedrooms":
    case "beds":
    case "baths":
      return "guests";
    case "amenities":
      return "amenities";
    case "nightlyPrice":
    case "cleaningFee":
    case "minNights":
      return "price";
    case "images":
      return "photos";
    default:
      return "basics";
  }
}

/** Maps each form field to the server issue codes that mark it, for inline field errors. */
export function fieldErrorsFrom(issues: readonly StayIssue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    if (!issue.field || out[issue.field]) continue;
    out[issue.field] = describeIssue(issue).message;
  }
  return out;
}

export interface StatusBanner {
  kind: "success" | "info" | "warning" | "neutral";
  title: string;
  body: string;
}

/** The banner for each state. `isLive` distinguishes a needs-changes draft that is still live to guests. */
export function statusBanner(status: StayStatus, issueCount: number, isLive: boolean): StatusBanner | null {
  switch (status) {
    case "live":
      return { kind: "success", title: "Live", body: "Guests can find and book this stay." };
    case "publishing":
      return {
        kind: "info",
        title: "Publishing…",
        body: "We are writing your description and checking your stay. This usually takes under a minute. You can leave this screen.",
      };
    case "needs_changes":
      return {
        kind: "warning",
        title: "Needs changes",
        body: isLive
          ? `Your live stay is unchanged. Fix these and save again:`
          : `Your stay is saved but not live yet. Fix these and save again:`,
      };
    case "paused":
      return { kind: "neutral", title: "Paused", body: "Guests cannot see or book this stay. Your details are kept." };
    default:
      return null;
  }
}

/** Whether a save goes live at once (only price, minimum nights and photos changed) or needs checking. */
export function saveNote(isLive: boolean): string {
  return isLive
    ? "Price, minimum nights and photo changes go live right away. Other changes are checked first."
    : "Your stay goes live when our checks pass. This can take a minute.";
}

/** The main button's title for each state. */
export function saveButtonTitle(status: StayStatus | "new"): string {
  switch (status) {
    case "publishing":
      return "Publishing…";
    case "needs_changes":
      return "Save and try again";
    case "paused":
      return "Save changes";
    case "live":
      return "Save changes";
    default:
      return "Save and publish";
  }
}

/** A host-facing sentence for a failed save, pause or resume. Known 409 codes get their own copy. */
export function saveErrorMessage(code: string): string {
  switch (code) {
    case "network":
      return "Check your connection and try again.";
    case "paused_with_bookings":
      return "This stay has an upcoming booking. Pause it after that booking, or cancel the booking first.";
    case "host_missing":
      return "Your company isn't set up to publish stays yet. Contact the Loom Stay team to finish linking it.";
    case "already_live":
      return "This stay is already live.";
    case "not_live":
      return "This stay is not live, so there is nothing to pause.";
    default:
      return "We couldn't save this. Try again.";
  }
}
