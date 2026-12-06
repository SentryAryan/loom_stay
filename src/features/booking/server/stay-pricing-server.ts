import { SANITY_SEARCH_URL } from "../../stays/sanity-config";
import { ApiError } from "../../stays/server/api-guard";

import type { StayLimits } from "../rules";

// Server only. The one place booking prices come from: the stay's own document in Sanity, read live
// (not from the CDN cache) with the id passed as a param. The app never supplies a price.

const QUERY = `*[_type == "property" && _id == $id][0]{ nightlyPrice, cleaningFee, minNights, maxGuests }`;
const TIMEOUT_MS = 15_000;

export interface StayPricing extends StayLimits {
  nightlyPrice: number;
  cleaningFee: number | undefined;
}

export async function getStayPricing(stayId: string): Promise<StayPricing> {
  let res: Response;
  try {
    res = await fetch(SANITY_SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, params: { id: stayId } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(502, "unavailable");
  }
  if (!res.ok) throw new ApiError(502, "unavailable");
  const body = (await res.json().catch(() => null)) as {
    result?: { nightlyPrice?: unknown; cleaningFee?: unknown; minNights?: unknown; maxGuests?: unknown } | null;
  } | null;
  const stay = body?.result;
  if (!stay || typeof stay.nightlyPrice !== "number" || stay.nightlyPrice <= 0) throw new ApiError(404, "stay_not_found");
  return {
    nightlyPrice: stay.nightlyPrice,
    cleaningFee: typeof stay.cleaningFee === "number" ? stay.cleaningFee : undefined,
    minNights: typeof stay.minNights === "number" && stay.minNights >= 1 ? stay.minNights : 1,
    maxGuests: typeof stay.maxGuests === "number" && stay.maxGuests >= 1 ? stay.maxGuests : 1,
  };
}
