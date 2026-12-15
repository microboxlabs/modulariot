"use client";

import { useEffect, useRef, type RefObject } from "react";

/** How far below the view the next rows start loading. */
const END_MARGIN = "0px 0px 240px 0px";

/**
 * An endless list's trigger: `onEndReached` runs when the element on `end`
 * (a line under the last row) scrolls into view inside `box`. Nothing runs
 * while `waiting`. A new observer after every load (`count`) sees the line at
 * once if it is still in view, as when the first rows do not fill the box.
 */
export function useEndReached(
  box: RefObject<HTMLElement | null>,
  end: RefObject<HTMLElement | null>,
  onEndReached: (() => void) | undefined,
  waiting: boolean,
  count: number
): void {
  const reached = useRef(onEndReached);
  useEffect(() => {
    reached.current = onEndReached;
  });
  const off = waiting || !onEndReached;
  useEffect(() => {
    const line = end.current;
    if (off || !line || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          reached.current?.();
        }
      },
      { root: box.current, rootMargin: END_MARGIN }
    );
    observer.observe(line);
    return () => observer.disconnect();
  }, [box, end, off, count]);
}
