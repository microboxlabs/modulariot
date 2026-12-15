import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether the viewport is narrower than `width` pixels. The server and the
 * hydration render answer false (desktop), so the markup always matches;
 * unlike `useMediaQuery`, which reads the window on the first render.
 */
export function useViewportBelow(width: number): boolean {
  const query = `(max-width: ${width - 0.02}px)`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = globalThis.matchMedia?.(query);
      media?.addEventListener("change", onChange);
      return () => media?.removeEventListener("change", onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => globalThis.matchMedia?.(query)?.matches ?? false,
    () => false
  );
}
