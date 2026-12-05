"use client";

import { useCallback, useEffect, useState } from "react";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";

/** The lists of Settings › Productos that keep their own Tarjetas/Lista choice. */
export type ProductsList = "products" | "coupons" | "codes" | "subscribers";

export function layoutStorageKey(list: ProductsList): string {
  return `settings.products.${list}.layout`;
}

function isLayout(value: string | null): value is CatalogLayout {
  return value === "cards" || value === "list";
}

/** The list's layout, kept in localStorage like the board's compact view. */
export function useStoredLayout(list: ProductsList, initial: CatalogLayout) {
  const key = layoutStorageKey(list);
  const [layout, setLayout] = useState<CatalogLayout>(initial);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (isLayout(saved)) setLayout(saved);
    } catch {
      // Storage unavailable (private mode); keep the in-memory value.
    }
  }, [key]);

  const update = useCallback(
    (next: CatalogLayout) => {
      setLayout(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Ignore persistence failures and keep in-memory state.
      }
    },
    [key]
  );

  return [layout, update] as const;
}
