import { bookingStore } from "../../booking/server/booking-store";
import { SANITY_DATASET, SANITY_PROJECT_ID } from "../../stays/sanity-config";
import { ApiError } from "../../stays/server/api-guard";
import { createSanityWriter, type Mutation, type SanityWriter } from "../../stays/server/sanity-write";
import { factsOf, generateCheckedCopy } from "../../stays/server/stay-copy";
import { hostDocumentId } from "./host-company-rules";
import { requireSafePropertyIds } from "./host-rules";
import {
  buildNewStayDraft,
  checkStayFields,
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
  pickOwnedStay,
  requireStayId,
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

/**
 * The one pipeline for create, edit and resume: write the draft, run the checks, and publish only if
 * every one passes (and `publishNow` is true: editing a paused stay must not un-pause it). `before` is
 * the version the edit started from; its copy is what the new facts are compared with. A failure
 * leaves the draft for the host to fix and never touches a live version.
 */
async function saveAndPublish(
  deps: StayDeps,
  input: { id: string; published: StayDoc | null; before: StayDoc | null; next: StayDoc; publishNow: boolean },
): Promise<StayPair> {
  const { id, published, before, next, publishNow } = input;
  const regenerate = needsNewCopy(before, next);
  // A draft whose copy is about to be replaced must not keep the old copy, or a later save could
  // publish text written for facts that no longer hold.
  const base = toWritableDoc(next, draftId(id));
  const draft = regenerate ? withoutCopy(base) : base;
  await deps.writer.mutate([{ createOrReplace: draft }]);

  const unpublished = (doc: Record<string, unknown>): StayPair => ({ id, published, draft: doc as unknown as StayDoc });
  if (checkStayFields(next).length > 0) return unpublished(draft);

  let finalDoc: Record<string, unknown> = base;
  if (regenerate) {
    const result = await generateCheckedCopy({
      documentId: draftId(id),
      facts: factsOf(next),
      actions: deps.writer.copyActions(),
    });
    if (!result.passed) return unpublished(draft);
    finalDoc = { ...base, ...result.copy };
  }

  if (!publishNow) {
    // Paused stay: keep the (now complete) draft, publish nothing.
    if (regenerate) await deps.writer.mutate([{ createOrReplace: finalDoc }]);
    return unpublished(finalDoc);
  }
  await publish(deps, id, finalDoc);
  return { id, published: { ...(finalDoc as unknown as StayDoc), _id: id }, draft: null };
}

async function publish(deps: StayDeps, id: string, doc: Record<string, unknown>): Promise<void> {
  const mutations: Mutation[] = [{ createOrReplace: { ...doc, _id: id } }, { delete: { id: draftId(id) } }];
  await deps.writer.mutate(mutations);
}

async function requireHost(deps: StayDeps, orgId: string): Promise<void> {
  const found = await deps.writer.query<string | null>(
    `*[_type == "host" && _id == $hostId && clerkOrgId == $orgId && !(_id in path("drafts.**"))][0]._id`,
    { hostId: hostDocumentId(orgId), orgId },
  );
  // A company created before hosts existed has no host document: it is linked by the Loom Stay team.
  if (!found) throw new ApiError(409, "host_missing");
}

export async function listStayStatuses(orgId: string, deps: StayDeps = stayDeps()): Promise<StayResponse[]> {
  const docs = await deps.writer.query<StayDoc[]>(HOST_OWNED_STAYS_RAW_QUERY, { orgId });
  return groupStays(docs).map((pair) => respond(pair, deps.now()));
}

export async function getStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  return respond(await loadOwned(deps, orgId, id), deps.now());
}

export async function createStay(orgId: string, request: CreateStayRequest, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  await requireHost(deps, orgId);
  await assertImagesExist(deps, request);
  const id = deps.newId();
  const draft = buildNewStayDraft({ id, orgId, request }) as unknown as StayDoc;
  const pair = await saveAndPublish(deps, { id, published: null, before: null, next: draft, publishNow: true });
  return respond(pair, deps.now(), true);
}

export async function updateStay(orgId: string, id: string, request: UpdateStayRequest, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  await assertImagesExist(deps, request);
  const before = pair.draft ?? pair.published;
  if (!before) throw new ApiError(404, "not_found");
  const next = { ...before, ...toSanityFields(request) } as StayDoc;
  // A paused stay (a complete draft, nothing live) stays paused when edited; resuming is its own action.
  const wasPaused = deriveStatus(pair, deps.now()).status === "paused";
  const saved = await saveAndPublish(deps, { id: pair.id, published: pair.published, before, next, publishNow: !wasPaused });
  return respond(saved, deps.now(), true);
}

/** Unpublishes a live stay. Refused while it has an upcoming booking. Pending draft edits are kept. */
export async function pauseStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  if (!pair.published) throw new ApiError(409, "not_live");
  if (await deps.hasUpcomingBookings([pair.id])) throw new ApiError(409, "paused_with_bookings");
  const draft = pair.draft ?? ({ ...pair.published, _id: draftId(pair.id) } as StayDoc);
  await deps.writer.mutate([{ createOrReplace: toWritableDoc(draft, draftId(pair.id)) }, { delete: { id: pair.id } }]);
  return respond({ id: pair.id, published: null, draft }, deps.now(), true);
}

/** Publishes a paused stay again, through the same checks as any save. */
export async function resumeStay(orgId: string, id: string, deps: StayDeps = stayDeps()): Promise<StayResponse> {
  const pair = await loadOwned(deps, orgId, id);
  if (pair.published) throw new ApiError(409, "already_live");
  if (!pair.draft) throw new ApiError(404, "not_found");
  return respond(await saveAndPublish(deps, { id: pair.id, published: null, before: pair.draft, next: pair.draft, publishNow: true }), deps.now(), true);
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
