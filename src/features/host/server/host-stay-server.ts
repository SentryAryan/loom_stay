import { bookingStore } from "../../booking/server/booking-store";
import { SANITY_DATASET, SANITY_PROJECT_ID } from "../../stays/sanity-config";
import { ApiError } from "../../stays/server/api-guard";
import { createSanityWriter, type MutateResult, type Mutation, type SanityWriter } from "../../stays/server/sanity-write";
import { factsOf, generateCheckedCopy } from "../../stays/server/stay-copy";
import { hostDocumentId } from "./host-company-rules";
import { requireSafePropertyIds } from "./host-rules";
import {
  buildNewStayDraft,
  checkStayFields,
  COPY_FAILED_FIELD,
  deriveStatus,
  draftId,
  groupStays,
  HOST_OWNED_STAY_RAW_QUERY,
  HOST_OWNED_STAYS_RAW_QUERY,
  IMAGE_ASSETS_QUERY,
  imageUrlFor,
  MAX_PHOTOS,
  needsNewCopy,
  newStayId,
  PAUSED_FIELD,
  pickOwnedStay,
  requireStayId,
  SERVER_MARKER_FIELDS,
  toSanityFields,
  toStayView,
  toWritableDoc,
  type CreateStayRequest,
  type HostStayView,
  type StayDoc,
  type StayIssue,
  type StayPair,
  type StayStatus,
  type UpdateStayRequest,
} from "./host-stay-rules";

// Server only. The draft-then-publish pipeline behind the host stay routes. Every operation starts
// from the organization id of the verified token, reads ownership live from Sanity, and writes only
// through the Mutations API. A stay becomes visible to guests in exactly one way: the final
// transaction in `publish`, run only after the field checks and the copy checks have passed.

export interface StayDeps {
  writer: SanityWriter;
  hasUpcomingBookings(propertyIds: string[]): Promise<boolean>;
  now(): number;
  newId(): string;
}

export function stayDeps(): StayDeps {
  return {
    writer: createSanityWriter(),
    hasUpcomingBookings: (ids) => bookingStore.hasUpcomingBookingsForProperties(requireSafePropertyIds(ids)),
    now: () => Date.now(),
    newId: () => newStayId(),
  };
}

export interface StayResponse {
  stay: HostStayView;
  status: StayStatus;
  issues: StayIssue[];
  isLive: boolean;
}

function respond(pair: StayPair, now: number, settled = false): StayResponse {
  const doc = pair.draft ?? pair.published;
  if (!doc) throw new ApiError(404, "not_found");
  const { status, issues, isLive } = deriveStatus(pair, now, settled);
  return { stay: toStayView(pair.id, doc), status, issues, isLive };
}

async function loadOwned(deps: StayDeps, orgId: string, id: string): Promise<StayPair> {
  requireStayId(id);
  const docs = await deps.writer.query<StayDoc[]>(HOST_OWNED_STAY_RAW_QUERY, { orgId, id, draftId: draftId(id) });
  return pickOwnedStay(docs, id);
}

async function assertImagesExist(deps: StayDeps, request: UpdateStayRequest): Promise<void> {
  if (!request.images || request.images.length === 0) return;
  const ids = [...new Set(request.images.map((image) => image.assetId))];
  if (request.images.length > MAX_PHOTOS) throw new ApiError(400, "invalid_request");
  const found = await deps.writer.query<number>(IMAGE_ASSETS_QUERY, { ids });
  if (found !== ids.length) throw new ApiError(400, "invalid_request");
}

const COPY_FIELDS = ["summary", "description", "highlights"] as const;

function withoutCopy(doc: Record<string, unknown>): Record<string, unknown> {
  const out = { ...doc };
  for (const key of COPY_FIELDS) delete out[key];
  return out;
}

function without(doc: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const out = { ...doc };
  for (const key of keys) delete out[key];
  return out;
}

/** The fields of a writable document as a patch `set`: everything but its id and type. */
function setOf(doc: Record<string, unknown>): Record<string, unknown> {
  return without(doc, ["_id", "_type"]);
}

/** The revision a document was read at, for `ifRevisionID`. Fails closed when it is missing. */
function revisionOf(doc: StayDoc | null | undefined): string {
  if (!doc || typeof doc._rev !== "string") throw new ApiError(502, "unavailable");
  return doc._rev;
}

function writtenRevision(result: MutateResult, id: string): string {
  const rev = result?.revisions?.[id];
  if (!rev) throw new ApiError(502, "unavailable");
  return rev;
}

/**
 * The one pipeline for create, edit and resume: write the draft, run the checks, and publish only if
 * every one passes (and `publishNow` is true: editing a paused stay must not un-pause it). `before` is
 * the version the edit started from; its copy is what the new facts are compared with. A failure
 * leaves the draft for the host to fix and never touches a live version.
 *
 * Every write is guarded by the revisions read at the start (or returned by the previous write), so two
 * saves, or a save and a pause, cannot overwrite each other: the loser gets 409 `conflict` and changes
 * nothing. The draft is written with a `patch` on its revision (or a `create`, which fails if the draft
 * appeared meanwhile). The publishing transaction patches the live document on its revision (or creates
 * it, failing if it appeared) and the draft on the revision this request wrote, so a pause or a second
 * edit that landed during generation, which can take minutes, makes it fail as a whole.
 */
async function saveAndPublish(
  deps: StayDeps,
  input: { id: string; pair: StayPair; before: StayDoc | null; next: StayDoc; publishNow: boolean },
): Promise<StayPair> {
  const { id, pair, before, next, publishNow } = input;
  const { published, draft: existingDraft } = pair;
  const dId = draftId(id);
  const regenerate = needsNewCopy(before, next);
  // A draft whose copy is about to be replaced must not keep the old copy, or a later save could
  // publish text written for facts that no longer hold. A new save also clears an earlier failure mark.
  const base = without(toWritableDoc(next, dId), [COPY_FAILED_FIELD]);
  const draft = regenerate ? withoutCopy(base) : base;
  const unset: string[] = [COPY_FAILED_FIELD, ...(regenerate ? COPY_FIELDS : [])];
  const written = await deps.writer.mutate([
    existingDraft ? { patch: { id: dId, ifRevisionID: revisionOf(existingDraft), set: setOf(draft), unset } } : { create: draft },
  ]);
  const draftRevision = writtenRevision(written, dId);

  const unpublished = (doc: Record<string, unknown>): StayPair => ({ id, published, draft: doc as unknown as StayDoc });
  if (checkStayFields(next).length > 0) return unpublished(draft);

  let finalDoc: Record<string, unknown> = base;
  if (regenerate) {
    let result;
    try {
      result = await generateCheckedCopy({ documentId: dId, facts: factsOf(next), actions: deps.writer.copyActions() });
    } catch (error) {
      // Best effort: the request is failing anyway, but the stay should not look like it is still generating.
      await markCopyFailed(deps, dId, draftRevision).catch(() => undefined);
      throw error;
    }
    if (!result.passed) {
      await markCopyFailed(deps, dId, draftRevision);
      return unpublished({ ...draft, [COPY_FAILED_FIELD]: true });
    }
    finalDoc = { ...base, ...result.copy };
  }

  if (!publishNow) {
    // Paused stay: keep the (now complete) draft, publish nothing.
    if (regenerate) {
      await deps.writer.mutate([{ patch: { id: dId, ifRevisionID: draftRevision, set: setOf(finalDoc) } }]);
    }
    return unpublished(finalDoc);
  }
  const live = without(finalDoc, SERVER_MARKER_FIELDS);
  await publish(deps, { id, published, live, draftRevision });
  return { id, published: { ...(live as unknown as StayDoc), _id: id }, draft: null };
}

async function markCopyFailed(deps: StayDeps, dId: string, revision: string): Promise<void> {
  await deps.writer.mutate([{ patch: { id: dId, ifRevisionID: revision, set: { [COPY_FAILED_FIELD]: true } } }]);
}

async function publish(
  deps: StayDeps,
  input: { id: string; published: StayDoc | null; live: Record<string, unknown>; draftRevision: string },
): Promise<void> {
  const { id, published, live, draftRevision } = input;
  const mutations: Mutation[] = [
    published ? { patch: { id, ifRevisionID: revisionOf(published), set: setOf(live) } } : { create: { ...live, _id: id } },
    // Guards the draft on the revision this request wrote; the delete itself cannot carry a revision.
    { patch: { id: draftId(id), ifRevisionID: draftRevision, set: { [COPY_FAILED_FIELD]: false } } },
    { delete: { id: draftId(id) } },
  ];
  await deps.writer.mutate(mutations);
}

/**
 * The id of the published host document linked to the company by `clerkOrgId`. A company made in the app
 * has `host-<orgId>`; one the Loom Stay team linked to a seeded host has that host's own id. The
 * canonical id wins when both exist.
 */
async function requireHost(deps: StayDeps, orgId: string): Promise<string> {
  const ids = await deps.writer.query<string[]>(
    `*[_type == "host" && clerkOrgId == $orgId && !(_id in path("drafts.**"))] | order(_id asc)._id`,
    { orgId },
  );
  const canonical = hostDocumentId(orgId);
  const found = ids.includes(canonical) ? canonical : ids[0];
  // A company created before hosts existed and not yet linked has no host document.
  if (!found) throw new ApiError(409, "host_missing");
  return found;
}

export async function listStayStatuses(orgId: string, deps: StayDeps = stayDeps()): Promise<StayResponse[]> {
  const docs = await deps.writer.query<StayDoc[]>(HOST_OWNED_STAYS_RAW_QUERY, { orgId });
  return groupStays(docs).map((pair) => respond(pair, deps.now()));
}

export interface HostStayListItem {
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
  status: StayStatus;
  issues: StayIssue[];
  isLive: boolean;
}

/** The Stays tab's rows: each owned stay's card fields plus its status. Built from the raw pair so a
 *  draft with no photo still lists, reading its picture from the first image it has. */
export async function listStaySummaries(orgId: string, deps: StayDeps = stayDeps()): Promise<HostStayListItem[]> {
  const docs = await deps.writer.query<StayDoc[]>(HOST_OWNED_STAYS_RAW_QUERY, { orgId });
  return groupStays(docs).map((pair) => {
    const doc = pair.draft ?? pair.published;
    if (!doc) throw new ApiError(404, "not_found");
    const view = toStayView(pair.id, doc);
    const firstImage = doc.images?.[0];
    const assetRef = firstImage?.asset?._ref;
    const imageUri = assetRef ? imageUrlFor(assetRef, SANITY_PROJECT_ID, SANITY_DATASET) : null;
    const { status, issues, isLive } = deriveStatus(pair, deps.now());
    return {
      id: view.id,
      title: view.title,
      city: view.city,
      state: view.region,
      country: view.country,
      category: view.category,
      rating: view.rating,
      reviewCount: view.reviewCount,
      pricePerNight: view.nightlyPrice,
      imageUri: imageUri ?? undefined,
      imageAlt: firstImage?.alt,
      status,
      issues,
      isLive,
    };
  });
}

export async function getStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  return respond(await loadOwned(deps, orgId, id), deps.now());
}

export async function createStay(orgId: string, request: CreateStayRequest, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const hostId = await requireHost(deps, orgId);
  await assertImagesExist(deps, request);
  const id = deps.newId();
  const draft = buildNewStayDraft({ id, orgId, hostId, request }) as unknown as StayDoc;
  const pair = await saveAndPublish(deps, { id, pair: { id, published: null, draft: null }, before: null, next: draft, publishNow: true });
  return respond(pair, deps.now(), true);
}

export async function updateStay(orgId: string, id: string, request: UpdateStayRequest, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  await assertImagesExist(deps, request);
  const before = pair.draft ?? pair.published;
  if (!before) throw new ApiError(404, "not_found");
  const next = { ...before, ...toSanityFields(request) } as StayDoc;
  // A paused stay (nothing live, the host's pause intent on its draft) stays paused however many edits
  // it takes to get it valid; only resuming publishes it. The intent is stored, not derived from how
  // complete the draft is, so a failed edit cannot lose it.
  const paused = !pair.published && before[PAUSED_FIELD] === true;
  const saved = await saveAndPublish(deps, { id: pair.id, pair, before, next, publishNow: !paused });
  return respond(saved, deps.now(), true);
}

/**
 * Unpublishes a live stay. Refused while it has an upcoming booking. Pending draft edits are kept. The
 * pause is recorded on the draft (`pausedByHost`) and cleared only by resuming. One transaction, guarded
 * on the revisions read: an edit that publishes or changes the stay meanwhile makes it fail with 409.
 */
export async function pauseStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  if (!pair.published) throw new ApiError(409, "not_live");
  if (await deps.hasUpcomingBookings([pair.id])) throw new ApiError(409, "paused_with_bookings");
  const dId = draftId(pair.id);
  const source = pair.draft ?? ({ ...pair.published, _id: dId } as StayDoc);
  const paused = { ...toWritableDoc(source, dId), [PAUSED_FIELD]: true };
  await deps.writer.mutate([
    pair.draft ? { patch: { id: dId, ifRevisionID: revisionOf(pair.draft), set: { [PAUSED_FIELD]: true } } } : { create: paused },
    { patch: { id: pair.id, ifRevisionID: revisionOf(pair.published), set: { [PAUSED_FIELD]: true } } },
    { delete: { id: pair.id } },
  ]);
  return respond({ id: pair.id, published: null, draft: paused as unknown as StayDoc }, deps.now(), true);
}

/** Publishes a paused stay again, through the same checks as any save. */
export async function resumeStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  if (pair.published) throw new ApiError(409, "already_live");
  if (!pair.draft) throw new ApiError(404, "not_found");
  const saved = await saveAndPublish(deps, { id: pair.id, pair, before: pair.draft, next: pair.draft, publishNow: true });
  return respond(saved, deps.now(), true);
}

/** How many photos the stay holds now (its draft, else its published version), for the upload limit. */
export async function photoCount(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<number> {
  const pair = await loadOwned(deps, orgId, id);
  return (pair.draft ?? pair.published)?.images?.length ?? 0;
}

export async function uploadStayImage(
  orgId: string,
  input: { stayId: string | null; bytes: Uint8Array; contentType: string; filename: string },
  deps: StayDeps = stayDeps(),
): Promise<{ assetId: string; url: string | null }> {
  // With a stay id, the stay must be the company's own and have room for another photo.
  if (input.stayId && (await photoCount(orgId, input.stayId, deps)) >= MAX_PHOTOS) throw new ApiError(409, "too_many_photos");
  const assetId = await deps.writer.uploadImage(input.bytes, input.contentType, input.filename);
  return { assetId, url: imageUrlFor(assetId, SANITY_PROJECT_ID, SANITY_DATASET) };
}
