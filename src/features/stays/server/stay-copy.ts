// Server only, and also imported by loomstay_sanity_studio/scripts (Node strips the types), so this file
// uses erasable TypeScript only and imports nothing. Generated stay copy (summary, description,
// highlights) must state only facts in the stay's own fields. Two checks guard that: checkCopy
// (deterministic, no model) and a model claim check. Both the generate-copy script and the host
// stay routes publish copy only when both pass.

export interface StayFacts {
  title?: string;
  category?: string;
  city?: string;
  region?: string;
  country?: string;
  amenities?: readonly string[];
  petsAllowed?: boolean;
  maxGuests?: number;
  bedrooms?: number;
  beds?: number;
  baths?: number;
  nightlyPrice?: number;
  cleaningFee?: number;
  minNights?: number;
  vibes?: readonly string[];
}

export interface StayCopy {
  summary?: string;
  description?: string;
  highlights?: readonly string[];
}

export interface CopyViolation {
  rule: string;
  text: string;
}

export const STAY_FACT_KEYS = [
  "title",
  "category",
  "city",
  "region",
  "country",
  "amenities",
  "petsAllowed",
  "maxGuests",
  "bedrooms",
  "beds",
  "baths",
  "nightlyPrice",
  "cleaningFee",
  "minNights",
  "vibes",
] as const;

/** GROQ projection of the facts, for `*[...]{...}` or `*[_id == $id][0]` followed by this. */
export const STAY_FACTS_PROJECTION = `{${STAY_FACT_KEYS.join(", ")}}`;

/** The facts the copy is written from, picked field by field from a stay document. */
export function factsOf(doc: Record<string, unknown>): StayFacts {
  const facts: Record<string, unknown> = {};
  for (const key of STAY_FACT_KEYS) if (doc[key] !== undefined && doc[key] !== null) facts[key] = doc[key];
  return facts as StayFacts;
}

// What the copy says depends on these. A change to any of them regenerates the copy; a change to
// price, minimum nights or photos does not (the stored copy is only re-checked against the new facts).
export const COPY_DEPENDENT_KEYS = [
  "title",
  "category",
  "city",
  "region",
  "country",
  "amenities",
  "petsAllowed",
  "maxGuests",
  "bedrooms",
  "beds",
  "baths",
] as const;

export function copyDependsOnChange(before: StayFacts, after: StayFacts): boolean {
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return COPY_DEPENDENT_KEYS.some((key) => JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null));
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

// Terms that stand for each amenity id. A term is allowed in the copy only if the stay has that amenity.
const AMENITY_TERMS: Record<string, string[]> = {
  "hot-tub": ["hot tub", "jacuzzi", "hot-tub"],
  pool: ["pool", "swim"],
  "ocean-view": ["ocean", "sea", "sea view"],
  fireplace: ["fireplace", "hearth", "fire"],
  "lake-view": ["lake", "lakeside", "lakefront"],
  "city-view": ["skyline", "city view", "city views"],
  "mountain-view": ["mountain", "mountains", "peak", "peaks"],
  workspace: ["workspace", "desk", "work"],
  wifi: ["wifi", "wi-fi"],
  kitchen: ["kitchen", "cook"],
  "air-conditioning": ["air conditioning", "air-conditioning", "a/c", "cooling"],
  parking: ["parking", "garage"],
  garden: ["garden", "lawn"],
};

// Concrete things a model likes to add. Allowed only when the facts back them (amenity, place, title, category).
const RISKY_NOUNS = [
  "sauna", "bbq", "barbecue", "grill", "balcony", "terrace", "deck", "rooftop", "patio", "gym", "beach", "ocean", "sea",
  "lake", "river", "mountain", "mountains", "forest", "pines", "ski", "cove", "trail", "hike", "hiking", "bikes", "bicycles",
  "breakfast", "chef", "jacuzzi", "fire pit", "firepit", "hammock", "canoe", "kayak", "boat", "view", "views", "skyline",
  "pool", "hot tub", "fireplace", "kitchen", "wifi", "wi-fi", "parking", "garage", "garden", "workspace", "desk",
  "air conditioning", "a/c", "lawn", "courtyard", "jetty", "waterfall", "desert", "island", "vineyard", "cinema", "piano",
  "snow", "ski-in", "concierge", "housekeeping", "cook",
];

const PET_YES = /\bpets?[- ]friendly\b|\bpets? (are )?welcome\b|\bdog(s)?\b|\bbring (your )?pets?\b|\bfour-legged\b/i;
const PET_NO = /\bno pets\b|\bpets? (are )?(not|n't) (allowed|welcome)\b/i;

const words = (s: unknown): string[] => String(s ?? "").toLowerCase().match(/[a-z0-9À-ɏ'/-]+/g) ?? [];
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const has = (text: string, term: string): boolean => new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`, "i").test(text);

export function allowedFor(facts: StayFacts): { allowedTerms: Set<string>; nums: Set<number>; capWords: Set<string> } {
  const place = [facts.city, facts.region, facts.country, facts.title].join(" ");
  const placeWords = words(place).flatMap((w) => [w, ...w.split("-")]);
  const allowedTerms = new Set<string>(placeWords);
  const amenities = facts.amenities ?? [];
  for (const t of [facts.category, ...amenities.flatMap((a) => AMENITY_TERMS[a] ?? [])]) {
    allowedTerms.add(String(t).toLowerCase());
    for (const w of words(t)) allowedTerms.add(w);
  }
  if (amenities.some((a) => a.endsWith("-view"))) ["view", "views"].forEach((w) => allowedTerms.add(w));
  const nums = new Set<number>(
    [facts.maxGuests, facts.bedrooms, facts.beds, facts.baths, facts.minNights, facts.nightlyPrice, facts.cleaningFee]
      .filter((n) => n !== undefined && n !== null)
      .map(Number),
  );
  const capWords = new Set<string>(placeWords.concat(["wi-fi", "wifi"]));
  return { allowedTerms, nums, capWords };
}

function numbersIn(text: string): { text: string; value: number }[] {
  const found: { text: string; value: number }[] = [];
  for (const m of text.matchAll(/\d[\d,.]*/g)) found.push({ text: m[0], value: Number(m[0].replace(/,/g, "")) });
  for (const m of text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?=[ -]+(bed|bath|guest|night|sleep|people|person))?/gi)) {
    const w = m[1].toLowerCase();
    // "one" is only a number claim when it counts something.
    if (w === "one" && !m[2] && !/^one[ -]+(bed|bath|guest|night)/i.test(text.slice(m.index))) continue;
    found.push({ text: m[0], value: NUMBER_WORDS[w] });
  }
  return found;
}

function sentences(text: unknown): string[] {
  return String(text ?? "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

/** Layer 1 of the "invents nothing" check. Deterministic, no model. */
export function checkCopy(facts: StayFacts, copy: StayCopy): { ok: boolean; violations: CopyViolation[] } {
  const v: CopyViolation[] = [];
  const fail = (rule: string, text: string) => v.push({ rule, text });
  const { allowedTerms, nums, capWords } = allowedFor(facts);
  const summary = String(copy.summary ?? "");
  const description = String(copy.description ?? "");
  const highlights = Array.isArray(copy.highlights) ? copy.highlights.map(String) : [];

  if (!summary) fail("shape", "summary missing");
  if (summary.length > 140) fail("shape", `summary is ${summary.length} characters (max 140)`);
  if (summary.includes("\n")) fail("shape", "summary has a line break");
  const n = sentences(description).length;
  if (n < 2 || n > 4) fail("shape", `description has ${n} sentences (need 2 to 4)`);
  if (highlights.length < 3 || highlights.length > 6) fail("shape", `${highlights.length} highlights (need 3 to 6)`);

  const parts: [string, string][] = [["summary", summary], ["description", description], ...highlights.map((h, i): [string, string] => [`highlight ${i + 1}`, h])];
  for (const [label, text] of parts) {
    for (const num of numbersIn(text)) {
      if (!nums.has(num.value)) fail("number", `${label}: "${num.text}" is not a number in the facts`);
    }
    // Capitalised words that are not the first word of a sentence or highlight must be a known place or the title.
    for (const s of label.startsWith("highlight") ? [text] : sentences(text)) {
      const toks = s.match(/[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ'-]*/g) ?? [];
      toks.slice(1).forEach((tok) => {
        if (/^[A-ZÀ-Þ]/.test(tok) && !capWords.has(tok.toLowerCase().replace(/'s$/, "")) && tok !== "I") {
          fail("proper-noun", `${label}: "${tok}" is not a place or title word in the facts`);
        }
      });
    }
    const lower = text.toLowerCase();
    for (const noun of RISKY_NOUNS) {
      if (has(lower, noun) && !allowedTerms.has(noun) && !noun.split(" ").every((w) => allowedTerms.has(w))) {
        fail("unbacked-feature", `${label}: "${noun}" is not backed by this stay's fields`);
      }
    }
    if (facts.petsAllowed === false && PET_YES.test(text)) fail("pets", `${label}: mentions pets but petsAllowed is false`);
    if (facts.petsAllowed === true && PET_NO.test(text)) fail("pets", `${label}: says no pets but petsAllowed is true`);
  }

  // Every highlight must map to a fact: an amenity term, place, category, pets, or a counted number.
  for (const h of highlights) {
    const lower = h.toLowerCase();
    const byTerm = [...allowedTerms].some((t) => t.length > 2 && has(lower, t));
    const byPets = facts.petsAllowed === true && /\bpet|\bdog/i.test(lower);
    const nv = numbersIn(h);
    const byNumber = nv.length > 0 && nv.every((x) => nums.has(x.value));
    if (!byTerm && !byPets && !byNumber) fail("highlight-unmapped", `"${h}" does not map to an amenity or fact`);
  }
  return { ok: v.length === 0, violations: v };
}

export const COPY_INSTRUCTION = `Write guest-facing copy for one rental stay, using only the facts in $facts.
Rules:
- Use only facts in $facts. Do not add numbers, places, amenities, views, distances, activities, services or events that are not in $facts.
- Do not mention the host, policies, reviews, ratings or prices.
- vibes only shape the tone. Never quote a vibe as a fact about the stay.
- Mention pets only if petsAllowed is true.
- summary: one line, at most 140 characters.
- description: 2 to 4 sentences.
- highlights: 3 to 6 short items, each one an amenity or a fact from $facts (for example "3 bedrooms").
- Write in plain English, no marketing superlatives.`;

export const CLAIM_CHECK_INSTRUCTION = `You check rental copy against facts. List every factual claim in $copy (a JSON object with summary, description, highlights), each with the key in $facts that supports it. A claim is supported only if $facts says it directly (an amenity id like hot-tub means a hot tub, lake-view means a lake view; counts must match). Tone words are not claims. Return JSON: {"claims":[{"text":string,"supportedBy":string|null}]}. Use null when no fact supports the claim.`;

/** The two Agent Actions calls, behind an interface so the script and the routes each bring their own transport. */
export interface CopyActions {
  /** Agent Actions `generate` with `noWrite`: returns the generated fields, writes nothing. */
  generate(input: { documentId: string; instruction: string; facts: StayFacts }): Promise<Record<string, unknown>>;
  /** Agent Actions `prompt` with JSON output. */
  claimCheck(input: { instruction: string; facts: StayFacts; copy: StayCopy }): Promise<Record<string, unknown>>;
}

export type CopyResult =
  | { passed: true; copy: Required<StayCopy>; violations: []; layer: 2; attempts: number }
  | { passed: false; copy: StayCopy | null; violations: string[]; layer: 0 | 1 | 2; attempts: number };

/** An error with this name is not turned into a failed result: it stops the whole run (the script's call budget). */
export const FATAL_COPY_ERROR = "CopyFatalError";

/**
 * Generates copy, then runs both checks, retrying with the violations as feedback. `passed` is true
 * only when the deterministic check and the claim check both pass. The copy is never written here.
 */
export async function generateCheckedCopy(input: {
  documentId: string;
  facts: StayFacts;
  actions: CopyActions;
  maxAttempts?: number;
}): Promise<CopyResult> {
  const { documentId, facts, actions } = input;
  const maxAttempts = input.maxAttempts ?? 3;
  let feedback = "";
  let last: CopyResult = { passed: false, copy: null, violations: ["no attempt made"], layer: 0, attempts: 0 };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const gen = await actions.generate({ documentId, instruction: COPY_INSTRUCTION + feedback, facts });
      const copy: StayCopy = {
        summary: gen.summary as string | undefined,
        description: gen.description as string | undefined,
        highlights: gen.highlights as string[] | undefined,
      };
      const layer1 = checkCopy(facts, copy);
      let violations = layer1.violations.map((v) => `${v.rule}: ${v.text}`);
      let layer: 1 | 2 = 1;
      if (layer1.ok) {
        layer = 2;
        const checked = await actions.claimCheck({ instruction: CLAIM_CHECK_INSTRUCTION, facts, copy });
        const claims = Array.isArray(checked.claims) ? (checked.claims as { text?: string; supportedBy?: string | null }[]) : null;
        violations = (claims ?? []).filter((c) => !c.supportedBy).map((c) => `unsupported claim: ${c.text}`);
        if (!claims) violations.push("claim check returned no claims");
      }
      if (violations.length === 0) {
        return { passed: true, copy: copy as Required<StayCopy>, violations: [], layer: 2, attempts: attempt };
      }
      last = { passed: false, copy, violations, layer, attempts: attempt };
      feedback = `\nYour previous attempt was rejected for these problems, fix them and stay strictly within $facts:\n- ${violations.join("\n- ")}`;
    } catch (error) {
      if ((error as Error | null)?.name === FATAL_COPY_ERROR) throw error;
      return { passed: false, copy: null, violations: [`error: ${(error as Error | null)?.message ?? "unknown"}`], layer: 0, attempts: attempt };
    }
  }
  return last;
}
