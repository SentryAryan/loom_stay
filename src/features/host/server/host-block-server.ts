import { bookingStore, type DateBlock, type DateConflict } from "../../booking/server/booking-store";
import { ApiError } from "../../stays/server/api-guard";
import { createSanityWriter } from "../../stays/server/sanity-write";
import { blockIdSchema, blockRequestSchema, checkBlockRange } from "./host-block-rules";
import { draftId, HOST_OWNED_STAY_RAW_QUERY, pickOwnedStay, requireStayId, type StayDoc } from "./host-stay-rules";

// Server only. Blocked dates for a stay the verified organization owns. Ownership is read live from
// Sanity on every call (a stay of another company, or one that does not exist, answers 404), and the
// dates themselves are guarded in Postgres, where a block is a date_claims row.

export interface BlockDeps {
  /** True when the organization owns the stay (draft or published). */
  ownsStay(orgId: string, stayId: string): Promise<boolean>;
  store: {
    listBlocks(stayId: string): Promise<DateBlock[]>;
    blockDates(stayId: string, checkIn: string, checkOut: string): Promise<{ blockId: string } | { conflicts: DateConflict[] }>;
    unblockDates(stayId: string, blockId: string): Promise<boolean>;
  };
  today(): string;
}

export function blockDeps(): BlockDeps {
  const writer = createSanityWriter();
  return {
    async ownsStay(orgId, stayId) {
      const docs = await writer.query<StayDoc[]>(HOST_OWNED_STAY_RAW_QUERY, { orgId, id: stayId, draftId: draftId(stayId) });
      try {
        pickOwnedStay(docs, stayId);
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return false;
        throw error;
      }
    },
    store: bookingStore,
    today: () => new Date().toISOString().slice(0, 10),
  };
}

async function requireOwned(deps: BlockDeps, orgId: string, stayId: string): Promise<void> {
  requireStayId(stayId);
  if (!(await deps.ownsStay(orgId, stayId))) throw new ApiError(404, "not_found");
}

export async function listBlocks(orgId: string, stayId: string, deps: BlockDeps = blockDeps()): Promise<{ blocks: DateBlock[] }> {
  await requireOwned(deps, orgId, stayId);
  return { blocks: await deps.store.listBlocks(stayId) };
}

export type BlockResult = { ok: true; block: DateBlock } | { ok: false; conflicts: DateConflict[] };

/** Blocks the nights, or says which booking, live hold or block is in the way. A bad range is a 400 with the rule that failed. */
export async function addBlock(orgId: string, stayId: string, body: unknown, deps: BlockDeps = blockDeps()): Promise<BlockResult> {
  await requireOwned(deps, orgId, stayId);
  const parsed = blockRequestSchema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "invalid_request");
  const rule = checkBlockRange(parsed.data, deps.today());
  if (rule) throw new ApiError(400, rule);
  const result = await deps.store.blockDates(stayId, parsed.data.checkIn, parsed.data.checkOut);
  if ("conflicts" in result) return { ok: false, conflicts: result.conflicts };
  return { ok: true, block: { id: result.blockId, checkIn: parsed.data.checkIn, checkOut: parsed.data.checkOut } };
}

export async function removeBlock(orgId: string, stayId: string, blockId: unknown, deps: BlockDeps = blockDeps()): Promise<void> {
  await requireOwned(deps, orgId, stayId);
  const parsed = blockIdSchema.safeParse(blockId);
  if (!parsed.success) throw new ApiError(400, "invalid_request");
  if (!(await deps.store.unblockDates(stayId, parsed.data))) throw new ApiError(404, "not_found");
}
