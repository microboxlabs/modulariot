/** The list's condition filter, in the URL: level codes separated by commas. */
export const CONDITION_PARAM = "icu_code";

/** The levels of an open case, the worst first. */
export const LEVEL_CODES = ["4", "3", "2", "1"] as const;

/** The cases on hold ("Ignorados"), which the list leaves out by default. */
export const HELD_CODE = "9";

/** Every condition the filter offers, in order. */
export const CONDITION_CODES = [...LEVEL_CODES, HELD_CODE] as const;

/**
 * The conditions a raw value names, in order. Empty for the list as it comes:
 * every level, without the cases on hold.
 */
export function parseConditions(raw: string | null | undefined): string[] {
  const codes = (raw ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  const known = CONDITION_CODES.filter((code) => codes.includes(code));
  // Another code (an old link's) goes to the server as it is.
  if (known.length === 0) return codes.slice(0, 1);
  const isDefault =
    known.length === LEVEL_CODES.length && !known.includes(HELD_CODE);
  return isDefault ? [] : known;
}

/** The conditions that are on: the levels, when none was chosen. */
export function conditionsOn(selected: readonly string[]): readonly string[] {
  return selected.length > 0 ? selected : LEVEL_CODES;
}

/**
 * `selected` with one condition turned on or off. Turning the last one off
 * goes back to every level, since a list of nothing is of no use.
 */
export function toggleCondition(
  selected: readonly string[],
  code: string
): string[] {
  const on = conditionsOn(selected);
  const next = on.includes(code)
    ? on.filter((other) => other !== code)
    : [...on, code];
  return parseConditions(next.join());
}

export interface ConditionRequests {
  /** The level list's `icu_code`, or null to not ask for it. */
  levels: string | null;
  /** Whether to ask for the cases on hold too. */
  held: boolean;
  /** The levels to keep among the rows; null keeps them all. */
  keep: readonly string[] | null;
}

/**
 * What to ask the server, which takes one condition at a time, or none for
 * every level, and lists the cases on hold apart. Some of the levels are
 * asked for as all of them, and the list keeps the chosen ones.
 */
export function conditionRequests(
  selected: readonly string[]
): ConditionRequests {
  const held = selected.includes(HELD_CODE);
  const levels = selected.filter((code) => code !== HELD_CODE);
  if (levels.length === 0) {
    return { levels: held ? null : "", held, keep: null };
  }
  if (levels.length === 1) return { levels: levels[0], held, keep: null };
  const all = levels.length === LEVEL_CODES.length;
  return { levels: "", held, keep: all ? null : levels };
}

export function matchesCondition(
  row: { ignored?: unknown; icu_code: string | number },
  { held, keep }: ConditionRequests
): boolean {
  return row.ignored ? held : !keep || keep.includes(String(row.icu_code));
}
