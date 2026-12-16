import type { TableItemType } from "../components/table-item.type";

/**
 * The symptoms list filters the server does not take yet: driver name, time
 * active, SLA and recurrence. They live in the URL under these names, as the
 * server ones do, and apply to the rows already loaded; the list keeps
 * loading pages while they hide every row. Each goes to the server once it
 * filters by it.
 */
export const LOCAL_PARAMS = {
  driver: "driver_name",
  active: "active",
  sla: "sla",
  recurrence: "recurrence",
  // Plates and trips typed one after another, separated by commas.
  terms: "terms",
} as const;

export const ACTIVE_BUCKETS = ["lt1h", "h1_d1", "d1_d7", "gt7d"] as const;
export const SLA_STATES = ["overdue", "due_soon", "on_time", "none"] as const;
export const RECURRENCE_BUCKETS = ["first", "few", "many"] as const;

type ActiveBucket = (typeof ACTIVE_BUCKETS)[number];
type SlaState = (typeof SLA_STATES)[number];
type RecurrenceBucket = (typeof RECURRENCE_BUCKETS)[number];

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** How long the case has been open, or was, until it closed. */
export function activeBucketOf(
  row: Pick<TableItemType, "date" | "endDate">,
  now: number = Date.now()
): ActiveBucket {
  const end = row.endDate ? new Date(row.endDate).getTime() : now;
  const ms = end - new Date(row.date).getTime();
  if (ms < HOUR_MS) return "lt1h";
  if (ms < DAY_MS) return "h1_d1";
  if (ms < 7 * DAY_MS) return "d1_d7";
  return "gt7d";
}

/** The SLA's state, as its badge colours it. */
export function slaStateOf(color: string | undefined): SlaState {
  if (color === "failure") return "overdue";
  if (color === "warning") return "due_soon";
  if (color === "success") return "on_time";
  return "none";
}

/** How many times the symptom happened on the trip, this time included. */
export function occurrenceOf(row: Pick<TableItemType, "recurrence_events">) {
  return (row.recurrence_events ?? 0) + 1;
}

export function recurrenceBucketOf(
  row: Pick<TableItemType, "recurrence_events">
): RecurrenceBucket {
  const times = occurrenceOf(row);
  if (times === 1) return "first";
  return times <= 5 ? "few" : "many";
}

/** Lower case and without accents, so "aravena" finds "ARAVENA". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** The terms in a parameter, without repeats (as the eye reads them). */
export function termsOf(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  return (text ?? "")
    .split(",")
    .map((term) => term.trim())
    .filter((term) => {
      const key = plain(term);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/**
 * How many of the terms a row's plates or trip carry. A term counts once,
 * whether it is found on the plate, on the trip or on both.
 */
export function termsMatched(
  row: Pick<
    TableItemType,
    "licensePlate" | "tripPlateNow" | "trip" | "tripCode"
  >,
  terms: readonly string[]
): number {
  const haystack = [
    row.licensePlate,
    row.tripPlateNow,
    row.tripCode,
    row.trip,
  ].map((text) => plain(text ?? ""));
  return terms.filter((term) => {
    const needle = plain(term);
    return haystack.some((text) => text.includes(needle));
  }).length;
}

/** Whether any of these filters is on. */
export function hasLocalFilters(params: URLSearchParams): boolean {
  return Object.values(LOCAL_PARAMS).some((param) => !!params.get(param));
}

/**
 * The rows the URL's local filters let through. `slaColorOf` gives a row's
 * SLA badge colour, which depends on the time now.
 */
export function locallyFiltered<T extends TableItemType>(
  rows: readonly T[],
  params: URLSearchParams,
  slaColorOf: (row: T) => string | undefined,
  now: number = Date.now()
): readonly T[] {
  const driver = plain(params.get(LOCAL_PARAMS.driver)?.trim() ?? "");
  const active = params.get(LOCAL_PARAMS.active);
  const sla = params.get(LOCAL_PARAMS.sla);
  const recurrence = params.get(LOCAL_PARAMS.recurrence);
  const terms = termsOf(params.get(LOCAL_PARAMS.terms));
  if (!driver && !active && !sla && !recurrence && terms.length === 0) {
    return rows;
  }
  // How many terms each row carries; the rows that carry none are out.
  const carried = new Map<T, number>();
  const kept = rows.filter((row) => {
    const count = termsMatched(row, terms);
    carried.set(row, count);
    if (terms.length > 0 && count === 0) {
      return false;
    }
    return (
      (!driver || plain(row.driver ?? "").includes(driver)) &&
      (!active || activeBucketOf(row, now) === active) &&
      (!sla || slaStateOf(slaColorOf(row)) === sla) &&
      (!recurrence || recurrenceBucketOf(row) === recurrence)
    );
  });
  // Any of the terms: the rows that carry the most come first. `sort` is
  // stable, so the rest keep their order.
  return terms.length > 1
    ? [...kept].sort((a, b) => (carried.get(b) ?? 0) - (carried.get(a) ?? 0))
    : kept;
}
