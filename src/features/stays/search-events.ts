import { countActiveFilters, type ParsedQuery } from "./search-stays";

// Properties for `stay_search_resulted`. It carries counts only: never the typed text, tokens or
// anything else the guest wrote (AGENTS.md).
export interface SearchResultedProperties {
  result_count: number;
  is_empty: boolean;
  active_filter_count: number;
  [key: string]: number | boolean;
}

export function searchResultedProperties(
  filters: ParsedQuery,
  resultCount: number,
): SearchResultedProperties {
  return {
    result_count: resultCount,
    is_empty: resultCount === 0,
    active_filter_count: countActiveFilters(filters),
  };
}

export interface SearchOutcome {
  event: "stay_search_resulted" | "stay_search_failed";
  properties: SearchResultedProperties | { reason: "error" };
}

/**
 * The event for a settled search, or null while it is still running or when nothing was searched
 * for. `isRefreshing` keeps the previous results on screen, so it is not a finished search and must
 * not report. The Search tab opens with no words and no filters and lists every stay; that default
 * load is not a search, so it stays out of the events.
 */
export function searchOutcome(
  status: "loading" | "error" | "empty" | "ready",
  isRefreshing: boolean,
  filters: ParsedQuery,
  resultCount: number,
): SearchOutcome | null {
  if (isRefreshing || status === "loading") return null;
  if (status === "error") return { event: "stay_search_failed", properties: { reason: "error" } };
  if (filters.words.length === 0 && countActiveFilters(filters) === 0) return null;
  return { event: "stay_search_resulted", properties: searchResultedProperties(filters, resultCount) };
}
