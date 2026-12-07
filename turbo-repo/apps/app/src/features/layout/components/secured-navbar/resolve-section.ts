/**
 * Maps a pathname's segments to the key under which its filter params are
 * registered in `getNavegationParams()`.
 *
 * Normally that is just the last segment (`/shipping` → `shipping`). Calendar
 * planning is the exception: it lives at `/calendar/<calendarId>/planning`, so
 * its last segment is `planning` — the very key the kanban planning board
 * registers. Left alone, the calendar renders the *kanban's* filter bar, whose
 * params nothing on the calendar reads.
 *
 * `calendar-planning` is synthetic on purpose: it matches no path segment, so
 * the bare `/calendar` landing page still resolves to an unregistered key and
 * stays bar-less.
 */
const TRIPS_BOARD_VIEWS = new Set([
  "planning",
  "dispatch",
  "delivery",
  "finished",
]);

export function resolveSection(segments: string[]): string | undefined {
  const finalPath = segments.at(-1);

  // Settings pages bring their own filter strips. Their last segments reuse
  // section keys (/users/settings/symptoms → "symptoms"), which would mount
  // that section's filter bar on top of the page's own.
  if (segments.includes("settings")) return undefined;

  if (segments.includes("calendar") && finalPath === "planning") {
    return "calendar-planning";
  }

  // The trips board's views reuse the kanban's last segments.
  if (
    segments.at(-2) === "trips" &&
    finalPath &&
    TRIPS_BOARD_VIEWS.has(finalPath)
  ) {
    return finalPath === "finished" ? "trips-finished" : "trips-board";
  }

  return finalPath;
}

export function segmentsOf(pathname: string): string[] {
  return pathname.split("/").filter(Boolean);
}
