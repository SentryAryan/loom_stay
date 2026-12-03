import { useAuth } from "@clerk/expo";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

import { posthog } from "@/config/posthog";

import { parseQuery, type ParsedQuery, type SortId } from "./search-stays";
import { needsModel } from "./understand-query";
import { understandSearch, type UnderstandOutcome } from "./understand-search-client";

interface SearchState {
  /** What is typed in the Search field. */
  text: string;
  setText: (text: string) => void;
  filters: ParsedQuery;
  /** Chip and filter-sheet edits. An edit cancels a model answer that is still on its way. */
  setFilters: (filters: ParsedQuery) => void;
  /** True while the model reads a sentence the regex could not be trusted with. */
  isUnderstanding: boolean;
  /** "Cut the search short": stop waiting for the model and use the code's own reading. */
  cancelUnderstanding: () => void;
  sort: SortId;
  setSort: (sort: SortId) => void;
  /** Changes with every search started from Home; use it as a `key` to remount the text field. */
  searchId: number;
  /** A fresh search from Home: new text, filters read from it, default sort. */
  startSearch: (text: string) => void;
  /** Re-reads the filters from the typed text (keeps the chosen sort). */
  commitText: () => void;
}

const SearchStateContext = createContext<SearchState | null>(null);

type SearchUnderstoodOutcome = UnderstandOutcome | "skipped";

function latencyBucket(ms: number): string {
  if (ms < 500) return "under_500ms";
  if (ms < 1500) return "500_1500ms";
  if (ms < 3000) return "1500_3000ms";
  if (ms < 8000) return "3_8s";
  if (ms < 20000) return "8_20s";
  return "over_20s";
}

// Outcome and timing only: never the sentence or what the model answered. PostHog failures never block.
function reportUnderstood(outcome: SearchUnderstoodOutcome, ms: number): void {
  posthog?.capture("stay_search_understood", { outcome, latency: latencyBucket(ms) });
}

// Search text, filters and sort live above the tabs because the filter and sort sheets are
// separate routes that must read and change the same state as the Search screen.
export function SearchStateProvider({ children }: { children: ReactNode }) {
  const { getToken } = useAuth();
  const [text, setText] = useState("");
  const [filters, setFilters] = useState<ParsedQuery>(() => parseQuery(""));
  const [isUnderstanding, setIsUnderstanding] = useState(false);
  const [sort, setSort] = useState<SortId>("best");
  const [searchId, setSearchId] = useState(0);
  // Counts every change to the filters, so a late model answer for an older sentence or an older
  // filter set is dropped. Only touched in callbacks, never read during render.
  const latestChange = useRef(0);
  // The model request in flight, if any, so it can be ended by the guest or replaced by a new search.
  const understanding = useRef<AbortController | null>(null);

  const endUnderstanding = useCallback(() => {
    understanding.current?.abort();
    understanding.current = null;
  }, []);

  const editFilters = useCallback(
    (next: ParsedQuery) => {
      latestChange.current += 1;
      endUnderstanding();
      setIsUnderstanding(false);
      setFilters(next);
    },
    [endUnderstanding],
  );

  // Sentences the regex reads fine are applied at once, exactly as before. The others wait (up to
  // the client timeout) for the model, and fall back to the regex result if it cannot answer.
  const applySentence = useCallback(
    async (sentence: string) => {
      latestChange.current += 1;
      const mine = latestChange.current;
      endUnderstanding();
      const regex = parseQuery(sentence);
      if (!needsModel(sentence, regex)) {
        setIsUnderstanding(false);
        setFilters(regex);
        if (sentence.trim()) reportUnderstood("skipped", 0);
        return;
      }
      const controller = new AbortController();
      understanding.current = controller;
      setIsUnderstanding(true);
      const started = Date.now();
      const result = await understandSearch(sentence, regex, () => getToken(), controller.signal);
      if (mine !== latestChange.current) return;
      understanding.current = null;
      setFilters(result.parsed);
      setIsUnderstanding(false);
      reportUnderstood(result.outcome, Date.now() - started);
    },
    [endUnderstanding, getToken],
  );

  const startSearch = useCallback(
    (next: string) => {
      setText(next);
      setSort("best");
      setSearchId((id) => id + 1);
      void applySentence(next);
    },
    [applySentence],
  );

  const commitText = useCallback(() => {
    void applySentence(text);
  }, [applySentence, text]);

  const value = useMemo(
    () => ({
      text,
      setText,
      filters,
      setFilters: editFilters,
      isUnderstanding,
      cancelUnderstanding: endUnderstanding,
      sort,
      setSort,
      searchId,
      startSearch,
      commitText,
    }),
    [text, filters, editFilters, isUnderstanding, endUnderstanding, sort, searchId, startSearch, commitText],
  );

  return <SearchStateContext.Provider value={value}>{children}</SearchStateContext.Provider>;
}

export function useSearchState(): SearchState {
  const state = useContext(SearchStateContext);
  if (!state) throw new Error("useSearchState must be used inside SearchStateProvider");
  return state;
}
