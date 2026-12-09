import { BOUNDS, MAX_PHOTOS, STAY_AMENITIES, STAY_CATEGORIES, type StayAmenity, type StayCategory } from "./stay-consts";
import type { HostStayView } from "./types";

export type { StayAmenity, StayCategory };

// The host stay form as plain data: what the fields hold, how a stay fills it, and how it becomes
// the strict request the server accepts. Pure, so the mapping and the checks can be unit tested. The
// request keys mirror `createStaySchema`/`updateStaySchema` exactly; nothing outside the allow-list
// is ever built here.

export const CATEGORY_LABELS: Record<StayCategory, string> = {
  cabin: "Cabin",
  beach: "Beach",
  city: "City",
  villa: "Villa",
};

/** Host-facing labels for every amenity the server allows (the guest app's list is a shorter subset). */
export const AMENITY_LABELS: Record<StayAmenity, string> = {
  "hot-tub": "Hot Tub",
  pool: "Pool",
  "ocean-view": "Ocean View",
  fireplace: "Fireplace",
  "lake-view": "Lake View",
  "city-view": "City View",
  "mountain-view": "Mountain View",
  workspace: "Workspace",
  wifi: "Wi-Fi",
  kitchen: "Kitchen",
  "air-conditioning": "Air Conditioning",
  parking: "Free Parking",
  garden: "Garden",
};

/** The order the chips show in, matching the design. */
export const AMENITY_ORDER: readonly StayAmenity[] = [
  "wifi",
  "kitchen",
  "fireplace",
  "hot-tub",
  "lake-view",
  "mountain-view",
  "pool",
  "workspace",
  "air-conditioning",
  "parking",
  "garden",
  "city-view",
  "ocean-view",
];

export interface StayImage {
  assetId: string;
  alt: string;
  /** A preview URL the server answered for an upload, kept only for the screen. */
  url?: string;
}

export interface StayForm {
  title: string;
  category: StayCategory | null;
  city: string;
  region: string;
  country: string;
  latitude: string;
  longitude: string;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  baths: number;
  petsAllowed: boolean;
  amenities: StayAmenity[];
  nightlyPrice: string;
  cleaningFee: string;
  minNights: string;
  images: StayImage[];
}

export type StayFormErrors = Partial<Record<StayFormField, string>>;

export type StayFormField =
  | "title"
  | "category"
  | "city"
  | "region"
  | "country"
  | "location"
  | "maxGuests"
  | "bedrooms"
  | "beds"
  | "baths"
  | "amenities"
  | "nightlyPrice"
  | "cleaningFee"
  | "minNights"
  | "images";

export const EMPTY_STAY_FORM: StayForm = {
  title: "",
  category: null,
  city: "",
  region: "",
  country: "",
  latitude: "",
  longitude: "",
  maxGuests: 2,
  bedrooms: 1,
  beds: 1,
  baths: 1,
  petsAllowed: false,
  amenities: [],
  nightlyPrice: "",
  cleaningFee: "",
  minNights: "1",
  images: [],
};

export function blankStayForm(): StayForm {
  return { ...EMPTY_STAY_FORM, amenities: [], images: [] };
}

/** Fills the form from a stay the host opened for editing. Missing values fall back to sane defaults. */
export function stayFormFromView(view: HostStayView): StayForm {
  return {
    title: view.title ?? "",
    category: (STAY_CATEGORIES as readonly string[]).includes(view.category ?? "") ? (view.category as StayCategory) : null,
    city: view.city ?? "",
    region: view.region ?? "",
    country: view.country ?? "",
    latitude: view.location ? String(view.location.latitude) : "",
    longitude: view.location ? String(view.location.longitude) : "",
    maxGuests: view.maxGuests ?? EMPTY_STAY_FORM.maxGuests,
    bedrooms: view.bedrooms ?? EMPTY_STAY_FORM.bedrooms,
    beds: view.beds ?? EMPTY_STAY_FORM.beds,
    baths: view.baths ?? EMPTY_STAY_FORM.baths,
    petsAllowed: view.petsAllowed ?? false,
    amenities: (view.amenities ?? []).filter((id): id is StayAmenity => (STAY_AMENITIES as readonly string[]).includes(id)),
    nightlyPrice: typeof view.nightlyPrice === "number" ? String(view.nightlyPrice) : "",
    cleaningFee: typeof view.cleaningFee === "number" ? String(view.cleaningFee) : "",
    minNights: typeof view.minNights === "number" ? String(view.minNights) : "1",
    images: (view.images ?? []).map((image) => ({ assetId: image.assetId, alt: image.alt, url: image.url })),
  };
}

function parsePositive(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isFinite(value) && value > 0 ? value : null;
}

function parseNonNegative(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isFinite(value) && value >= 0 ? value : null;
}

function parseIntInRange(text: string, range: { min: number; max: number }): number | null {
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= range.min && value <= range.max ? value : null;
}

function parseFloatInRange(text: string, range: { min: number; max: number }): number | null {
  if (text.trim() === "") return null;
  const value = Number(text.trim());
  return Number.isFinite(value) && value >= range.min && value <= range.max ? value : null;
}

export interface BuiltRequest {
  title: string;
  category: StayCategory;
  amenities: StayAmenity[];
  petsAllowed: boolean;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  baths: number;
  city: string;
  region: string;
  country: string;
  location: { latitude: number; longitude: number };
  nightlyPrice: number;
  cleaningFee: number;
  minNights: number;
  images: { assetId: string; alt: string }[];
}

export type BuildResult = { ok: true; request: BuiltRequest } | { ok: false; errors: StayFormErrors };

/**
 * Form -> the strict request. Blocks a save only on things the server would reject outright (bad
 * numbers, a missing photo description, too many photos, duplicates). Price bounds are publish checks,
 * not request errors, so a positive price is accepted here and the server reports `price_out_of_range`.
 */
export function toStayRequest(form: StayForm): BuildResult {
  const errors: StayFormErrors = {};

  const title = form.title.trim();
  if (title.length < BOUNDS.title.min || title.length > BOUNDS.title.max) errors.title = "Add a title for your stay.";

  const category = form.category;
  if (category === null) errors.category = "Choose a type of stay.";

  const city = form.city.trim();
  const region = form.region.trim();
  const country = form.country.trim();
  if (!city) errors.city = "Add a city.";
  if (!region) errors.region = "Add a region.";
  if (!country) errors.country = "Add a country.";

  const latitude = parseFloatInRange(form.latitude, { min: -90, max: 90 });
  const longitude = parseFloatInRange(form.longitude, { min: -180, max: 180 });
  if (latitude === null || longitude === null) errors.location = "Add the latitude and longitude.";

  const maxGuests = parseIntInRange(String(form.maxGuests), BOUNDS.maxGuests);
  const bedrooms = parseIntInRange(String(form.bedrooms), BOUNDS.bedrooms);
  const beds = parseIntInRange(String(form.beds), BOUNDS.beds);
  const baths = parseFloatInRange(String(form.baths), BOUNDS.baths);
  if (maxGuests === null) errors.maxGuests = "Guests must be between 1 and 30.";
  if (bedrooms === null) errors.bedrooms = "Bedrooms must be between 0 and 20.";
  if (beds === null) errors.beds = "Beds must be between 1 and 40.";
  if (baths === null) errors.baths = "Bathrooms must be between 0.5 and 20.";

  const amenities = [...new Set(form.amenities)];
  if (!amenities.every((id) => (STAY_AMENITIES as readonly string[]).includes(id))) {
    errors.amenities = "Pick amenities from the list.";
  }

  const nightlyPrice = parsePositive(form.nightlyPrice);
  const cleaningFee = parseNonNegative(form.cleaningFee);
  const minNights = parseIntInRange(form.minNights, BOUNDS.minNights);
  if (nightlyPrice === null) errors.nightlyPrice = "Add a nightly price.";
  if (cleaningFee === null) errors.cleaningFee = "Add a cleaning fee (0 is fine).";
  if (minNights === null) errors.minNights = "Minimum nights must be between 1 and 60.";

  if (form.images.length > MAX_PHOTOS) errors.images = `You can add up to ${MAX_PHOTOS} photos.`;
  else if (form.images.some((image) => !image.assetId || image.alt.trim().length < BOUNDS.altText.min)) {
    errors.images = "Add a short description for each photo.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    request: {
      title,
      category: category as StayCategory,
      amenities,
      petsAllowed: form.petsAllowed,
      maxGuests: maxGuests as number,
      bedrooms: bedrooms as number,
      beds: beds as number,
      baths: baths as number,
      city,
      region,
      country,
      location: { latitude: latitude as number, longitude: longitude as number },
      nightlyPrice: nightlyPrice as number,
      cleaningFee: cleaningFee as number,
      minNights: minNights as number,
      images: form.images.map((image) => ({ assetId: image.assetId, alt: image.alt.trim() })),
    },
  };
}

/** What "A N night stay costs a guest" shows: nights x price + cleaning fee. Null until both are known. */
export function exampleStayCost(form: StayForm): { nights: number; total: number } | null {
  const nights = parseIntInRange(form.minNights, BOUNDS.minNights);
  const price = parsePositive(form.nightlyPrice);
  const fee = parseNonNegative(form.cleaningFee);
  if (nights === null || price === null || fee === null) return null;
  return { nights, total: Math.round((nights * price + fee) * 100) / 100 };
}

export function toggleAmenity(list: readonly StayAmenity[], id: StayAmenity): StayAmenity[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export const STEPPER_STEPS = {
  maxGuests: 1,
  bedrooms: 1,
  beds: 1,
  baths: 0.5,
} as const;

export type StepperField = keyof typeof STEPPER_STEPS;
