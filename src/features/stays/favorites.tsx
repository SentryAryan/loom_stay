import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { posthog } from "@/config/posthog";

interface Favorites {
  favorites: ReadonlySet<string>;
  /** Flips a stay's heart and reports `stay_favorite_toggled` (no text, no personal data). */
  toggleFavorite: (id: string, source: "search" | "details") => void;
}

const FavoritesContext = createContext<Favorites | null>(null);

// Hearts live in memory, shared so Search rows and the details screen agree.
export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<ReadonlySet<string>>(new Set());

  // The event fires here, not inside the state updater: updaters can run twice in StrictMode.
  const toggleFavorite = useCallback(
    (id: string, source: "search" | "details") => {
      const isFavorite = !favorites.has(id);
      posthog?.capture("stay_favorite_toggled", { is_favorite: isFavorite, source });
      setFavorites((current) => {
        const next = new Set(current);
        if (isFavorite) next.add(id);
        else next.delete(id);
        return next;
      });
    },
    [favorites],
  );

  const value = useMemo(() => ({ favorites, toggleFavorite }), [favorites, toggleFavorite]);
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): Favorites {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used inside FavoritesProvider");
  return ctx;
}
