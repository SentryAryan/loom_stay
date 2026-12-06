const IMAGE_PARAMS = "?auto=format&fit=crop&w=1200&h=900&q=80";
const AVATAR_PARAMS = "?auto=format&fit=crop&w=224&h=224&q=80";

// One property by id. `$id` is always a param. References are expanded with `->` only to read
// their text; policy fields are shown word for word.
export const STAY_DETAILS_QUERY = `*[_type == "property" && _id == $id][0]{
  "id": _id, title, summary, description, highlights, city, region, country, category, rating, reviewCount,
  nightlyPrice, cleaningFee, minNights, maxGuests, bedrooms, beds, baths, amenities, petsAllowed,
  "images": images[]{ alt, "url": asset->url },
  "host": host->{ name, superhost, hostingSince, "photoUrl": photo.asset->url, "photoAlt": photo.alt },
  "cancellation": cancellationPolicy->{ title, summary, body },
  "houseRules": houseRules->{ title, summary, body, rules },
  "checkInOut": checkInOut->{ title, summary, body }
}`;

interface RawPolicy {
  title?: string;
  summary?: string;
  body?: string;
  rules?: string[];
}

export interface RawStayDetails {
  id: string;
  title?: string;
  summary?: string;
  description?: string;
  highlights?: string[];
  city?: string;
  region?: string;
  country?: string;
  category?: string;
  rating?: number;
  reviewCount?: number;
  nightlyPrice?: number;
  cleaningFee?: number;
  minNights?: number;
  maxGuests?: number;
  bedrooms?: number;
  beds?: number;
  baths?: number;
  amenities?: string[];
  petsAllowed?: boolean;
  images?: { alt?: string; url?: string }[];
  host?: { name?: string; superhost?: boolean; hostingSince?: number; photoUrl?: string; photoAlt?: string } | null;
  cancellation?: RawPolicy | null;
  houseRules?: RawPolicy | null;
  checkInOut?: RawPolicy | null;
}

export interface Policy {
  title: string;
  summary: string;
  body: string;
  rules: readonly string[];
}

export interface StayDetails {
  id: string;
  title: string;
  place: string;
  category: string;
  rating: number;
  reviewCount: number;
  pricePerNight: number;
  minNights: number;
  maxGuests: number;
  cleaningFee: number;
  /** Nightly price x minimum nights + cleaning fee: there are no dates yet. */
  total: number;
  description: string;
  highlights: readonly string[];
  facts: string;
  /** Sanity amenity ids, most notable first; "pets" is added when pets are allowed. */
  amenityIds: readonly string[];
  images: readonly { url: string; alt: string }[];
  host: { name: string; superhost: boolean; hostingSince?: number; photoUrl?: string; photoAlt: string } | null;
  cancellation: Policy | null;
  houseRules: Policy | null;
  checkInOut: Policy | null;
}

function toPolicy(raw?: RawPolicy | null): Policy | null {
  if (!raw?.title || !raw.body) return null;
  return { title: raw.title, summary: raw.summary ?? "", body: raw.body, rules: raw.rules ?? [] };
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

// A property without a title, place, price or photo is treated as not found instead of crashing.
export function toStayDetails(raw: RawStayDetails | null | undefined): StayDetails | null {
  if (!raw || !raw.title || !raw.city || !raw.country || typeof raw.nightlyPrice !== "number") return null;
  const images = (raw.images ?? [])
    .filter((i): i is { alt?: string; url: string } => !!i.url)
    .map((i) => ({ url: `${i.url}${IMAGE_PARAMS}`, alt: i.alt ?? raw.title ?? "" }));
  if (images.length === 0) return null;

  const known = raw.amenities ?? [];
  // Same rule as `toStay`: pets sit after the first two amenities.
  const amenityIds = raw.petsAllowed ? [...known.slice(0, 2), "pets", ...known.slice(2)] : known;
  const minNights = raw.minNights ?? 1;
  const facts = [
    raw.maxGuests ? plural(raw.maxGuests, "guest", "guests") : null,
    typeof raw.bedrooms === "number" ? plural(raw.bedrooms, "bedroom", "bedrooms") : null,
    raw.beds ? plural(raw.beds, "bed", "beds") : null,
    raw.baths ? plural(raw.baths, "bath", "baths") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    id: raw.id,
    title: raw.title,
    place: `${raw.city}, ${raw.country}`,
    category: raw.category ?? "",
    rating: raw.rating ?? 0,
    reviewCount: raw.reviewCount ?? 0,
    pricePerNight: raw.nightlyPrice,
    minNights,
    maxGuests: raw.maxGuests ?? 1,
    cleaningFee: raw.cleaningFee ?? 0,
    total: raw.nightlyPrice * minNights + (raw.cleaningFee ?? 0),
    description: raw.description ?? raw.summary ?? "",
    highlights: raw.highlights ?? [],
    facts,
    amenityIds,
    images,
    host: raw.host?.name
      ? {
          name: raw.host.name,
          superhost: !!raw.host.superhost,
          hostingSince: raw.host.hostingSince,
          photoUrl: raw.host.photoUrl ? `${raw.host.photoUrl}${AVATAR_PARAMS}` : undefined,
          photoAlt: raw.host.photoAlt ?? raw.host.name,
        }
      : null,
    cancellation: toPolicy(raw.cancellation),
    houseRules: toPolicy(raw.houseRules),
    checkInOut: toPolicy(raw.checkInOut),
  };
}
