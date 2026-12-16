/**
 * How pressing each condition is, the most first: code black, then critical,
 * compromised, under observation and stable; the cases on hold after them,
 * and those already under treatment last, since someone has them.
 */
const RANK: Readonly<Record<string, number>> = {
  "code black": 0,
  critic: 1,
  "critical condition": 1,
  compromised: 2,
  "compromised condition": 2,
  observation: 3,
  "under observation": 3,
  stable: 4,
  "stable condition": 4,
  remission: 4,
  "ignore condition": 6,
  treatment: 7,
  "under treatment": 7,
};

/** Where a condition the list does not know goes: after the open ones. */
const UNKNOWN = 5;

/**
 * `rows` from the most pressing condition to the least; within a condition,
 * in the order they came (the server's).
 */
export function byCondition<T extends { readonly condition: string }>(
  rows: readonly T[]
): T[] {
  const rank = (row: T) => RANK[row.condition] ?? UNKNOWN;
  // `sort` is stable: the same condition keeps the server's order.
  return [...rows].sort((a, b) => rank(a) - rank(b));
}
