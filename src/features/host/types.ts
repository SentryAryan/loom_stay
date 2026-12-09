import type { ChargeCurrency } from "../booking/charge";

// What the host routes return and the app reads. The server builds both shapes field by field.

export interface HostStay {
  id: string;
  title?: string;
  city?: string;
  state?: string;
  country?: string;
  category?: string;
  rating?: number;
  reviewCount?: number;
  pricePerNight?: number;
  imageUri?: string;
  imageAlt?: string;
}

/** The status the host sees for one stay, derived by the server from its documents alone. */
export type StayStatus = "live" | "publishing" | "needs_changes" | "paused";

/** The reasons behind `needs_changes`. Codes only; the app maps them to sentences (stay-status.ts). */
export type StayIssueCode =
  | "title_missing"
  | "price_out_of_range"
  | "cleaning_fee_out_of_range"
  | "no_photos"
  | "too_many_photos"
  | "photo_alt_missing"
  | "location_invalid"
  | "category_invalid"
  | "amenity_invalid"
  | "fields_incomplete"
  | "copy_failed"
  | "publish_failed";

export interface StayIssue {
  code: StayIssueCode;
  field?: string;
}

/** One row in the Stays tab: the stay's own fields, its status, its reasons, and whether guests can see it. */
export interface HostStayListItem extends HostStay {
  status: StayStatus;
  issues: StayIssue[];
  isLive: boolean;
}

/** The only shape a host reads back for one stay: the editable fields plus its status. */
export interface HostStayView {
  id: string;
  title?: string;
  category?: string;
  amenities: string[];
  petsAllowed?: boolean;
  maxGuests?: number;
  bedrooms?: number;
  beds?: number;
  baths?: number;
  city?: string;
  region?: string;
  country?: string;
  location?: { latitude: number; longitude: number };
  nightlyPrice?: number;
  cleaningFee?: number;
  minNights?: number;
  images: { assetId: string; alt: string; url?: string }[];
  rating?: number;
  reviewCount?: number;
}

export interface StayResponse {
  stay: HostStayView;
  status: StayStatus;
  issues: StayIssue[];
  isLive: boolean;
}

export interface HostBlock {
  id: string;
  checkIn: string;
  checkOut: string;
}

export interface BlockConflict {
  checkIn: string;
  checkOut: string;
  kind: "booking" | "hold" | "block";
}

export interface HostBooking {
  id: string;
  propertyId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  amountMinor: number;
  currency: ChargeCurrency;
  guestFirstName: string | null;
}

// `organizationId` rides along on a failed company creation whose organization already exists, so a retry finishes it.
// `conflicts` rides along on a `dates_unavailable` block answer with the ranges already in the way.
export type HostCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; organizationId?: string; conflicts?: BlockConflict[] };

// A block request's conflict answer: the ranges already booked, held or blocked.
export interface BlockConflictResult {
  error: "dates_unavailable";
  conflicts: BlockConflict[];
}

export interface HostCompanyCreated {
  organizationId: string;
  hostId: string;
}
