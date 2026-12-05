import { useAuth } from "@clerk/expo";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { posthog } from "@/config/posthog";

import { fetchSavedIds, sendSaved } from "./saved-stays-client";

interface Favorites {
  favorites: ReadonlySet<string>;
  /** Flips a stay's heart and reports `stay_favorite_toggled` (no text, no personal data). */
  toggleFavorite: (id: string, source: "search" | "details") => void;
}

interface SavedState {
  owner: string | null;
  ids: ReadonlySet<string>;
}

const FavoritesContext = createContext<Favorites | null>(null);
const EMPTY: ReadonlySet<string> = new Set();

function withStay(state: SavedState, owner: string, id: string, saved: boolean): SavedState {
  const next = new Set(state.owner === owner ? state.ids : EMPTY);
  if (saved) next.add(id);
  else next.delete(id);
  return { owner, ids: next };
}

// Hearts are saved per guest on our server (Clerk privateMetadata via /api/saved-stays). The heart
// flips at once; if the server refuses, it flips back. Writes go one at a time so quick taps cannot
// overtake each other. Shared so Search rows, the details screen and Profile agree.
export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, userId, getToken } = useAuth();
  const currentUser = isSignedIn && userId ? userId : null;
  // The list is stored with the guest it belongs to, so a sign-out or a different guest reads as
  // empty without resetting state inside an effect.
  const [saved, setSaved] = useState<SavedState>({ owner: null, ids: EMPTY });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const owner = useRef<string | null>(null);
  const tokenGetter = useRef(getToken);

  useEffect(() => {
    tokenGetter.current = getToken;
    owner.current = currentUser;
  }, [getToken, currentUser]);

  // Load the guest's list on sign-in.
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    void fetchSavedIds(() => tokenGetter.current()).then((ids) => {
      if (cancelled) return;
      if (ids) setSaved({ owner: currentUser, ids: new Set(ids) });
      else posthog?.capture("saved_stays_sync_failed", { action: "load" });
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const favorites = saved.owner === currentUser ? saved.ids : EMPTY;

  // The event fires here, not inside the state updater: updaters can run twice in StrictMode.
  const toggleFavorite = useCallback(
    (id: string, source: "search" | "details") => {
      if (!currentUser) return;
      const isSaved = !favorites.has(id);
      posthog?.capture("stay_favorite_toggled", { is_favorite: isSaved, source });
      const update = (value: boolean) => setSaved((existing) => withStay(existing, currentUser, id, value));
      update(isSaved);
      queue.current = queue.current.then(async () => {
        const ids = await sendSaved(() => tokenGetter.current(), id, isSaved);
        if (ids || owner.current !== currentUser) return;
        update(!isSaved);
        posthog?.capture("saved_stays_sync_failed", { action: isSaved ? "save" : "unsave" });
      });
    },
    [favorites, currentUser],
  );

  const value = useMemo(() => ({ favorites, toggleFavorite }), [favorites, toggleFavorite]);
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): Favorites {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used inside FavoritesProvider");
  return ctx;
}
