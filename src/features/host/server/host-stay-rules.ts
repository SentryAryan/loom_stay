import { z } from "zod";

import { SANITY_DATASET, SANITY_PROJECT_ID } from "../../stays/sanity-config";
import { ApiError } from "../../stays/server/api-guard";
import { checkCopy, copyDependsOnChange, factsOf, type StayCopy, type StayFacts } from "../../stays/server/stay-copy";
import { hostDocumentId } from "./host-company-rules";

// Server only. Pure rules for what a host company may write to its stays: a strict allow-list, field
// and price bounds, the mapping from a request to Sanity fields, the server-set defaults, the queries
// that find a company's stays (published and draft), and the status derived from them. No network.

// ---------- who may edit ----------

/** Admins and managers edit; members stay read-only. Read from the verified token's role. */
export function canEditStays(role: string): boolean {
  return role === "org:admin" || role === "org:manager";
}

// ---------- allow-list ----------

// The same lists as the `property` schema in loomstay_sanity_studio.
export const STAY_CATEGORIES = ["cabin", "beach", "city", "villa"] as const;
export const STAY_AMENITIES = [
  "hot-tub",
  "pool",
  "ocean-view",
  "fireplace",
  "lake-view",
  "city-view",
  "mountain-view",
  "workspace",
  "wifi",
  "kitchen",
  "air-conditioning",
  "parking",
  "garden",
] as const;

export const MAX_PHOTOS = 24;

export const BOUNDS = {
  title: { min: 3, max: 100 },
  place: { min: 1, max: 80 },
  altText: { min: 1, max: 200 },
  maxGuests: { min: 1, max: 30 },
  bedrooms: { min: 0, max: 20 },
  beds: { min: 1, max: 40 },
  baths: { min: 0.5, max: 20 },
  minNights: { min: 1, max: 60 },
  // Price bounds are publish checks (a host sees "price out of range"), not request errors.
  nightlyPrice: { min: 10, max: 5000 },
  cleaningFee: { min: 0, max: 1000 },
} as const;

const text = (range: { min: number; max: number }) => z.string().trim().min(range.min).max(range.max);
const int = (range: { min: number; max: number }) => z.number().int().min(range.min).max(range.max);

// The asset id returned by /api/host/stay-image: `image-<hash>-<width>x<height>-<format>`.
const IMAGE_ASSET_ID = /^image-[A-Za-z0-9]{20,64}-\d{1,5}x\d{1,5}-(jpg|jpeg|png|webp)$/;

const imageSchema = z.object({ assetId: z.string().regex(IMAGE_ASSET_ID), alt: text(BOUNDS.altText) }).strict();

const locationSchema = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict();

// Every field a host may send, and no others (`.strict()` rejects `host`, `rating`, `reviewCount`,
// `slug`, `summary`, `description`, `highlights`, `vibes`, policy references, `clerkOrgId`, anything).
const stayFields = {
  title: text(BOUNDS.title),
  category: z.enum(STAY_CATEGORIES),
  amenities: z.array(z.enum(STAY_AMENITIES)).max(STAY_AMENITIES.length),
  petsAllowed: z.boolean(),
  maxGuests: int(BOUNDS.maxGuests),
  bedrooms: int(BOUNDS.bedrooms),
  beds: int(BOUNDS.beds),
  baths: z.number().min(BOUNDS.baths.min).max(BOUNDS.baths.max).multipleOf(0.5),
  city: text(BOUNDS.place),
  region: text(BOUNDS.place),
  country: text(BOUNDS.place),
  location: locationSchema,
  nightlyPrice: z.number().positive().finite(),
  cleaningFee: z.number().min(0).finite(),
  minNights: int(BOUNDS.minNights),
  images: z.array(imageSchema).max(MAX_PHOTOS),
};

const uniqueAmenities = (value: { amenities?: readonly string[] }) => !value.amenities || new Set(value.amenities).size === value.amenities.length;

// Photos may be added after the first save, so a new stay can be a draft without them; it is not
// published until `no_photos` is resolved.
export const createStaySchema = z.object(stayFields).strict().refine(uniqueAmenities, { message: "duplicate_amenity" });

export const updateStaySchema = z
  .object(stayFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "empty_update" })
  .refine(uniqueAmenities, { message: "duplicate_amenity" });

export type CreateStayRequest = z.infer<typeof createStaySchema>;
export type UpdateStayRequest = z.infer<typeof updateStaySchema>;

/** Property ids are `property-<slug or uuid>`; the same shape host-rules.ts accepts for bookings. */
export const STAY_ID = /^property-[a-z0-9-]{1,100}$/;

export function requireStayId(id: string): string {
  if (!STAY_ID.test(id)) throw new ApiError(404, "not_found");
  return id;
}

export function draftId(id: string): string {
  return `drafts.${id}`;
}

export function publishedId(id: string): string {
  return id.startsWith("drafts.") ? id.slice("drafts.".length) : id;
}

// ---------- mapping and server-set defaults ----------

// The standard policies every host stay starts with (changeable in Studio). Server-set, never from the request.
export const DEFAULT_POLICY_IDS = {
  cancellationPolicy: "policy-cancel-moderate",
  houseRules: "policy-rules-standard",
  checkInOut: "policy-checkin-afternoon",
} as const;

const ref = (id: string) => ({ _type: "reference", _ref: id });

/** `property-<random>` from a UUID: lowercase hex and dashes only, so it passes STAY_ID. */
export function newStayId(uuid: string = crypto.randomUUID()): string {
  return `property-${uuid.toLowerCase()}`;
}

export function slugFor(title: string, id: string): string {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "stay";
  return `${base}-${id.replace(/^property-/, "").slice(0, 8)}`;
}

/** Request fields -> Sanity fields, picked one by one so nothing outside the allow-list can pass. */
export function toSanityFields(input: UpdateStayRequest): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const simple = [
    "title",
    "category",
    "amenities",
    "petsAllowed",
    "maxGuests",
    "bedrooms",
    "beds",
    "baths",
    "city",
    "region",
    "country",
    "nightlyPrice",
    "cleaningFee",
    "minNights",
  ] as const;
  for (const key of simple) if (input[key] !== undefined) out[key] = input[key];
  if (input.location) out.location = { _type: "geopoint", lat: input.location.latitude, lng: input.location.longitude };
  if (input.images) {
    // Sanity asset ids are content-addressed, so the same file picked twice has the same id. Drop
    // repeats, then key every entry uniquely: `_key`s must be unique inside the array or the write
    // is rejected, and a truncated hash alone would collide.
    const seen = new Set<string>();
    const unique = input.images.filter((image) => {
      if (seen.has(image.assetId)) return false;
      seen.add(image.assetId);
      return true;
    });
    out.images = unique.map((image, index) => ({
      _type: "image",
      _key: `${image.assetId.slice(6, 18)}-${index}`,
      asset: ref(image.assetId),
      alt: image.alt,
    }));
  }
  return out;
}

/**
 * A new stay's draft: the request's fields plus everything the server sets. `host` is the company's
 * own host document: `hostId` when given (a company linked by hand to a seeded host), else `host-<orgId>`.
 */
export function buildNewStayDraft(input: { id: string; orgId: string; hostId?: string; request: CreateStayRequest }): Record<string, unknown> {
  const { id, orgId, request } = input;
  return {
    ...toSanityFields(request),
    _id: draftId(id),
    _type: "property",
    slug: { _type: "slug", current: slugFor(request.title, id) },
    host: ref(input.hostId ?? hostDocumentId(orgId)),
    rating: 0,
    reviewCount: 0,
    cancellationPolicy: ref(DEFAULT_POLICY_IDS.cancellationPolicy),
    houseRules: ref(DEFAULT_POLICY_IDS.houseRules),
    checkInOut: ref(DEFAULT_POLICY_IDS.checkInOut),
  };
}

// ---------- queries ----------

// A stay belongs to a company when its host reference points to a PUBLISHED host whose clerkOrgId
// matches. Run in the `raw` perspective so drafts are included. `$orgId` is always a param.
const OWNED_HOST_IDS = `*[_type == "host" && !(_id in path("drafts.**")) && clerkOrgId == $orgId]._id`;

// Every field of the document (so a draft written back from it loses nothing), plus the host id.
const STAY_FIELDS = `..., "hostId": host._ref`;

/** Every stay the company owns, published and draft, for the Stays tab. */
export const HOST_OWNED_STAYS_RAW_QUERY = `*[_type == "property" && host._ref in ${OWNED_HOST_IDS}] | order(title asc) {${STAY_FIELDS}}`;

/** One stay (its published document and its draft) if the company owns it. `$id` and `$draftId` are params. */
export const HOST_OWNED_STAY_RAW_QUERY = `*[_type == "property" && _id in [$id, $draftId] && host._ref in ${OWNED_HOST_IDS}] {${STAY_FIELDS}}`;

/** True when every asset id exists as an image asset. */
export const IMAGE_ASSETS_QUERY = `count(*[_type == "sanity.imageAsset" && _id in $ids])`;

// ---------- grouping and status ----------

export interface StayDoc extends StayFacts, StayCopy {
  _id: string;
  _updatedAt?: string;
  images?: { alt?: string; asset?: { _ref?: string } }[];
  location?: { lat?: number; lng?: number };
  [key: string]: unknown;
}

export interface StayPair {
  id: string;
  published: StayDoc | null;
  draft: StayDoc | null;
}

/** Groups raw documents by stay id. */
export function groupStays(docs: readonly StayDoc[]): StayPair[] {
  const pairs = new Map<string, StayPair>();
  for (const doc of docs) {
    const id = publishedId(doc._id);
    const pair = pairs.get(id) ?? { id, published: null, draft: null };
    if (doc._id.startsWith("drafts.")) pair.draft = doc;
    else pair.published = doc;
    pairs.set(id, pair);
  }
  return [...pairs.values()];
}

/** Resolves the one stay a company asked for, or 404 when it is not theirs (or does not exist). */
export function pickOwnedStay(docs: readonly StayDoc[], id: string): StayPair {
  const pair = groupStays(docs).find((candidate) => candidate.id === id);
  if (!pair) throw new ApiError(404, "not_found");
  return pair;
}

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

const REQUIRED_FIELDS = ["title", "category", "city", "region", "country", "maxGuests", "bedrooms", "beds", "baths", "nightlyPrice", "cleaningFee", "minNights"] as const;

/** Field checks every publish must pass, whether or not the copy is regenerated. Reasons are codes, never model text. */
export function checkStayFields(doc: Partial<StayDoc>): StayIssue[] {
  const issues: StayIssue[] = [];
  const add = (code: StayIssueCode, field?: string) => issues.push(field ? { code, field } : { code });

  for (const key of REQUIRED_FIELDS) if (doc[key] === undefined || doc[key] === null || doc[key] === "") add("fields_incomplete", key);
  if (typeof doc.title === "string" && doc.title.trim().length < BOUNDS.title.min) add("title_missing", "title");
  if (!(STAY_CATEGORIES as readonly string[]).includes(String(doc.category))) add("category_invalid", "category");
  if (!(doc.amenities ?? []).every((a) => (STAY_AMENITIES as readonly string[]).includes(a))) add("amenity_invalid", "amenities");

  const price = doc.nightlyPrice;
  if (typeof price === "number" && !(price >= BOUNDS.nightlyPrice.min && price <= BOUNDS.nightlyPrice.max)) add("price_out_of_range", "nightlyPrice");
  const fee = doc.cleaningFee;
  if (typeof fee === "number" && !(fee >= BOUNDS.cleaningFee.min && fee <= BOUNDS.cleaningFee.max)) add("cleaning_fee_out_of_range", "cleaningFee");

  const images = doc.images ?? [];
  if (images.length === 0) add("no_photos", "images");
  if (images.length > MAX_PHOTOS) add("too_many_photos", "images");
  if (images.some((image) => !image.alt || !image.alt.trim())) add("photo_alt_missing", "images");

  const { lat, lng } = doc.location ?? {};
  if (typeof lat !== "number" || typeof lng !== "number" || lat < -90 || lat > 90 || lng < -180 || lng > 180) add("location_invalid", "location");
  return issues;
}

/** Does this document already hold copy that passes the deterministic check against its own facts? */
export function hasPassingCopy(doc: StayDoc): boolean {
  const copy: StayCopy = { summary: doc.summary, description: doc.description, highlights: doc.highlights };
  return Boolean(doc.summary && doc.description && doc.highlights?.length) && checkCopy(factsOf(doc), copy).ok;
}

/**
 * Whether saving `next` (the merged document) needs new copy: no passing copy yet, or a field the copy
 * is written from changed compared with `before` (the last saved version, if any).
 */
export function needsNewCopy(before: StayDoc | null, next: StayDoc): boolean {
  if (!hasPassingCopy(next)) return true;
  return before !== null && copyDependsOnChange(factsOf(before), factsOf(next));
}

export type StayStatus = "live" | "publishing" | "needs_changes" | "paused";

export interface StayStatusResult {
  status: StayStatus;
  /** Why it needs changes. Empty otherwise. */
  issues: StayIssue[];
  /** True while a published version is visible to guests, whatever the draft holds. */
  isLive: boolean;
}

// Fields the server sets on a draft and the host can never send (the request schemas are strict and
// `toSanityFields` picks field by field). `PAUSED_FIELD` is the host's pause intent: set by pause,
// cleared only when the stay is published again. `COPY_FAILED_FIELD` records that generation ran and
// failed, so a failed save reads as such at once instead of looking like it is still running.
export const PAUSED_FIELD = "pausedByHost";
export const COPY_FAILED_FIELD = "copyFailed";
export const SERVER_MARKER_FIELDS = [PAUSED_FIELD, COPY_FAILED_FIELD] as const;

// A save runs generation inside its own request. A draft with good fields but no copy yet, touched this
// recently and not marked failed, is taken to be that request still working.
export const PUBLISHING_WINDOW_MS = 120_000;

/**
 * The status the host sees, derived from the stored documents alone (nothing is kept between requests).
 * `settled` is true for the answer to a save, pause or resume: that request has finished, so a draft
 * without copy is a failure, not a generation still running.
 */
export function deriveStatus(pair: Pick<StayPair, "published" | "draft">, now: number = Date.now(), settled = false): StayStatusResult {
  if (pair.published && !pair.draft) return { status: "live", issues: [], isLive: true };
  const draft = pair.draft;
  if (!draft) return { status: "needs_changes", issues: [{ code: "fields_incomplete" }], isLive: false };

  const isLive = pair.published !== null;
  const issues = checkStayFields(draft);
  if (issues.length > 0) return { status: "needs_changes", issues, isLive };
  if (hasPassingCopy(draft)) {
    // Complete and passing but unpublished. The host's pause is the only intended reason; anything else
    // is a publish that did not go through (a transaction that failed or lost a race).
    if (!isLive && draft[PAUSED_FIELD] === true) return { status: "paused", issues: [], isLive };
    return { status: "needs_changes", issues: [{ code: "publish_failed" }], isLive };
  }
  if (draft[COPY_FAILED_FIELD] === true) return { status: "needs_changes", issues: [{ code: "copy_failed" }], isLive };
  const touched = draft._updatedAt ? Date.parse(draft._updatedAt) : Number.NaN;
  if (!settled && Number.isFinite(touched) && now - touched < PUBLISHING_WINDOW_MS) return { status: "publishing", issues: [], isLive };
  return { status: "needs_changes", issues: [{ code: "copy_failed" }], isLive };
}

// ---------- photos ----------

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

/** The real format from the first bytes, so a wrong Content-Type or a renamed file is refused. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const at = (offset: number, ...values: number[]) => values.every((value, i) => bytes[offset + i] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/**
 * Reads a request body into bytes, refusing as soon as it passes `limit`. Unlike `arrayBuffer()`, a
 * chunked body with no Content-Length is never buffered past the limit: the stream is cancelled.
 */
export async function readBodyLimited(body: ReadableStream<Uint8Array> | null, limit: number = MAX_IMAGE_BYTES): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(413, "image_too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export const IMAGE_EXTENSION: Record<ImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Validates an upload: size first (413), then declared type, then real type (415). */
export function checkImageUpload(input: { contentType: string | null; bytes: Uint8Array }): ImageType {
  if (input.bytes.byteLength === 0) throw new ApiError(400, "invalid_request");
  if (input.bytes.byteLength > MAX_IMAGE_BYTES) throw new ApiError(413, "image_too_large");
  const declared = (input.contentType ?? "").split(";")[0].trim().toLowerCase();
  const actual = detectImageType(input.bytes);
  if (!(IMAGE_TYPES as readonly string[]).includes(declared) || actual === null || declared !== actual) {
    throw new ApiError(415, "unsupported_image");
  }
  return actual;
}

/** Public CDN url of an image asset id (`image-<hash>-<w>x<h>-<ext>`), for the host's own preview. */
export function imageUrlFor(assetId: string, projectId: string, dataset: string): string | null {
  const match = /^image-([A-Za-z0-9]+)-(\d+x\d+)-([a-z]+)$/.exec(assetId);
  return match ? `https://cdn.sanity.io/images/${projectId}/${dataset}/${match[1]}-${match[2]}.${match[3]}` : null;
}

// ---------- what the host sees ----------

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

/** The only shape a host reads back: picked field by field, never the raw document. */
export function toStayView(id: string, doc: StayDoc): HostStayView {
  const { lat, lng } = doc.location ?? {};
  return {
    id,
    title: doc.title,
    category: doc.category,
    amenities: [...(doc.amenities ?? [])],
    petsAllowed: doc.petsAllowed,
    maxGuests: doc.maxGuests,
    bedrooms: doc.bedrooms,
    beds: doc.beds,
    baths: doc.baths,
    city: doc.city,
    region: doc.region,
    country: doc.country,
    location: typeof lat === "number" && typeof lng === "number" ? { latitude: lat, longitude: lng } : undefined,
    nightlyPrice: doc.nightlyPrice,
    cleaningFee: doc.cleaningFee,
    minNights: doc.minNights,
    images: (doc.images ?? []).flatMap((image) => (image.asset?._ref ? [{ assetId: image.asset._ref, alt: image.alt ?? "", url: imageUrlFor(image.asset._ref, SANITY_PROJECT_ID, SANITY_DATASET) ?? undefined }] : [])),
    rating: typeof doc.rating === "number" ? doc.rating : undefined,
    reviewCount: typeof doc.reviewCount === "number" ? doc.reviewCount : undefined,
  };
}

const SYSTEM_FIELDS = new Set(["_updatedAt", "_createdAt", "_rev", "hostId"]);

/** A document ready to write back: system fields and projection-only helpers removed, id and type kept. */
export function toWritableDoc(doc: StayDoc, id: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) if (!SYSTEM_FIELDS.has(key) && value !== undefined) out[key] = value;
  out._id = id;
  out._type = "property";
  return out;
}
