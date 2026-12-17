/** A date filter's range: "YYYY-MM-DD HH:mm:ss" in the viewer's time zone, as the picker gives. */
export interface DateRange {
  from: string;
  to: string;
}

/** The picker includes the entire last second of the selected day. */
export function withinDateRange(time: number, range: DateRange): boolean {
  const from = Date.parse(range.from.replace(" ", "T"));
  const to = Date.parse(range.to.replace(" ", "T"));
  return time >= from && time < to + 1000;
}

/**
 * A date filter's range, as its capsule shows it: "Nov 1 – 20"
 * this year, with the year otherwise, one date when it is a single day.
 * Takes "YYYY-MM-DD HH:mm:ss" in the viewer's time zone, as the picker gives.
 */
export function formatDateRange(
  range: DateRange,
  lang: string | undefined,
  now: number = Date.now()
): string {
  const from = new Date(range.from.replace(" ", "T"));
  const to = new Date(range.to.replace(" ", "T"));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return "";
  const year = new Date(now).getFullYear();
  const thisYear = from.getFullYear() === year && to.getFullYear() === year;
  const format = new Intl.DateTimeFormat(
    lang,
    thisYear ? { day: "numeric", month: "short" } : { dateStyle: "medium" }
  );
  if (from.toDateString() === to.toDateString()) return format.format(from);
  return format.formatRange(from, to);
}
