"use client";

import { useEffect, type RefObject } from "react";

/**
 * Closes a popover on a mousedown outside `ref`, or on Escape. `also` is a
 * part of it drawn elsewhere, such as a menu in a portal.
 */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
  also?: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || also?.current?.contains(target))
        return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [ref, open, close, also]);
}
