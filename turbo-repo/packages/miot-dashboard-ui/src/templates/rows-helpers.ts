/**
 * Template helpers over all the rows of a query (`rows` in the context), so a
 * single-value widget can show a total or one row's value without the query
 * being reshaped into one row:
 *
 *   {{sumRows rows "total"}}  {{avgRows rows "total"}}
 *   {{minRows rows "total"}}  {{maxRows rows "total"}}
 *   {{countRows rows}}        {{countRows rows "total"}}
 *   {{pickRow rows "estado" "Fallido" "total"}}
 *
 * A condition narrows the rows they use: `pickRow` compares its match column
 * with `op` (equal by default), the others take `where`, `op` and `value`:
 *
 *   {{pickRow rows "total" "5" "estado" op="gt"}}
 *   {{sumRows rows "total" where="estado" op="eq" value="Entregado"}}
 *   {{countRows rows where="total" op="gte" value="10"}}
 *
 * Several conditions are built as values and combined, `allOf` for "and",
 * `anyOf` for "or", and given as `where`:
 *
 *   {{sumRows rows "total" where=(allOf (cond "estado" "eq" "Entregado")
 *                                       (cond "total" "gte" "10"))}}
 *   {{pickRow rows "total" where=(anyOf (cond "a" "eq" "x") (cond "b" "eq" "y"))}}
 *
 * (`pickRow` with only a value column and `where`: the first row passing it.)
 *
 * Operators: eq, ne, gt, gte, lt, lte, contains. Against a number, cells
 * compare as numbers (blank or text cells fail); otherwise as text (contains
 * ignores case).
 *
 * They compose with the others: `{{formatNumber (sumRows rows "total")}}`.
 * Their `Rows`/`Row` suffix keeps them apart from column names (a helper
 * named `count` would hide a column read as `{{count}}`).
 */

const FALLBACK = "-";

type Row = Readonly<Record<string, unknown>>;

/** Handlebars passes its options object last; these are the arguments before it. */
function argsOf(args: readonly unknown[]): unknown[] {
  return args.slice(0, -1);
}

export type RowCompareOp =
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains";

export const ROW_COMPARE_OPS: readonly RowCompareOp[] = [
  "eq",
  "ne",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
];

function isCompareOp(value: unknown): value is RowCompareOp {
  return (ROW_COMPARE_OPS as readonly unknown[]).includes(value);
}

/** The named options (`where=… op=… value=…`) of a helper call. */
function hashOf(args: readonly unknown[]): Record<string, unknown> {
  const options = args.at(-1) as { hash?: Record<string, unknown> } | undefined;
  return options?.hash ?? {};
}

function asNumber(value: unknown): number | null {
  if (isBlank(value) || typeof value === "object") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asText(value: unknown): string | undefined {
  return typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
    ? String(value)
    : undefined;
}

/** Whether a cell passes `cell op value` (eq when the op is unknown). */
export function compareCell(
  cell: unknown,
  op: unknown,
  value: unknown,
): boolean {
  if (op === "contains") {
    return (asText(cell) ?? "")
      .toLowerCase()
      .includes((asText(value) ?? "").toLowerCase());
  }
  const a = asNumber(cell);
  const b = asNumber(value);
  // Against a number, a blank or text cell never passes (only "not equal").
  if (b !== null && a === null) return op === "ne";
  const order =
    a !== null && b !== null
      ? a - b
      : (asText(cell) ?? "").localeCompare(asText(value) ?? "");
  switch (op) {
    case "ne":
      return order !== 0;
    case "gt":
      return order > 0;
    case "gte":
      return order >= 0;
    case "lt":
      return order < 0;
    case "lte":
      return order <= 0;
    default:
      return order === 0;
  }
}

/** One condition, or several combined: what `cond`, `allOf` and `anyOf` make. */
export type RowCondition =
  | { kind: "cond"; column: string; op: RowCompareOp; value: string }
  | { kind: "all" | "any"; conditions: RowCondition[] };

function isCondition(value: unknown): value is RowCondition {
  if (!value || typeof value !== "object") return false;
  const condition = value as Record<string, unknown>;
  if (condition.kind === "cond") {
    return (
      typeof condition.column === "string" &&
      isCompareOp(condition.op) &&
      typeof condition.value === "string"
    );
  }
  return (
    (condition.kind === "all" || condition.kind === "any") &&
    Array.isArray(condition.conditions) &&
    condition.conditions.length > 0 &&
    condition.conditions.every(isCondition)
  );
}

/** Whether a row passes a condition. */
function passes(row: Row, condition: RowCondition): boolean {
  if (condition.kind === "cond") {
    return compareCell(
      cell(row, condition.column),
      condition.op,
      condition.value,
    );
  }
  return condition.kind === "all"
    ? condition.conditions.every((c) => passes(row, c))
    : condition.conditions.some((c) => passes(row, c));
}

/**
 * The call's row filter: `where=(allOf …)` / `(anyOf …)` / `(cond …)`, or the
 * short `where="column" op="…" value="…"`; none keeps every row.
 */
function filterOf(args: readonly unknown[]): ((row: Row) => boolean) | null {
  const hash = hashOf(args);
  if (!Object.hasOwn(hash, "where")) return null;
  const { where, op, value } = hash;
  if (isCondition(where)) return (row) => passes(row, where);
  if (typeof where !== "string" || where === "") return () => false;
  return (row) => compareCell(cell(row, where), op, value);
}

/** The rows that pass the call's condition, if any. */
function rowsWhere(rows: unknown, args: readonly unknown[]): Row[] {
  const all = rowsOf(rows);
  const filter = filterOf(args);
  return filter ? all.filter(filter) : all;
}

/** `{{cond "estado" "eq" "Entregado"}}`: one condition, for `where`. */
export function condHelper(...args: unknown[]): RowCondition {
  const [column, op, value] = argsOf(args);
  return {
    kind: "cond",
    column: asText(column) ?? "",
    op: isCompareOp(op) ? op : "eq",
    value: asText(value) ?? "",
  };
}

function combine(
  kind: "all" | "any",
  args: readonly unknown[],
): RowCondition | undefined {
  const conditions = argsOf(args);
  if (!conditions.length || !conditions.every(isCondition)) return undefined;
  return { kind, conditions };
}

/** Every condition must pass ("and"). */
export function allOfHelper(...args: unknown[]): RowCondition | undefined {
  return combine("all", args);
}

/** At least one condition must pass ("or"). */
export function anyOfHelper(...args: unknown[]): RowCondition | undefined {
  return combine("any", args);
}

export function rowLiteralHelper(...args: unknown[]): string | undefined {
  const [value] = args;
  if (typeof value !== "string") return undefined;
  try {
    const decoded: unknown = JSON.parse(value);
    return typeof decoded === "string" ? decoded : undefined;
  } catch {
    return undefined;
  }
}

function rowsOf(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is Row =>
      row !== null && typeof row === "object" && !Array.isArray(row),
  );
}

function cell(row: Row, column: unknown): unknown {
  return typeof column === "string" && Object.hasOwn(row, column)
    ? row[column]
    : undefined;
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}

/** The column's numeric values; blank and non-numeric cells are skipped. */
function numbersOf(rows: readonly Row[], column: unknown): number[] {
  return rows
    .map((row) => cell(row, column))
    .filter(
      (value) =>
        typeof value === "number" ||
        (typeof value === "string" && value.trim() !== ""),
    )
    .map(Number)
    .filter(Number.isFinite);
}

export function sumHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  return String(numbersOf(rowsWhere(rows, args), column).reduce((total, n) => total + n, 0));
}

export function avgHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const kept = rowsWhere(rows, args);
  const numbers = numbersOf(kept, column);
  if (numbers.length === 0) return FALLBACK;
  return String(numbers.reduce((total, n) => total + n, 0) / numbers.length);
}

export function minHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rowsWhere(rows, args), column);
  if (numbers.length === 0) return FALLBACK;
  return String(
    numbers.reduce((minimum, n) => Math.min(minimum, n), Number.POSITIVE_INFINITY),
  );
}

export function maxHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rowsWhere(rows, args), column);
  if (numbers.length === 0) return FALLBACK;
  return String(
    numbers.reduce((maximum, n) => Math.max(maximum, n), Number.NEGATIVE_INFINITY),
  );
}

/** The number of rows; with a column, of rows where it is not blank. */
export function countHelper(...args: unknown[]): string {
  const [rows, ...columns] = argsOf(args);
  const all = rowsWhere(rows, args);
  if (columns.length === 0) return String(all.length);
  return String(all.filter((row) => !isBlank(cell(row, columns[0]))).length);
}

/**
 * The value column of the first row whose match column passes `op` against
 * the value (equal by default).
 */
export function pickHelper(...args: unknown[]): string {
  const params = argsOf(args);
  // {{pickRow rows "total" where=(allOf …)}}: the first row passing `where`.
  if (params.length === 2) {
    const [rows, valueColumn] = params;
    const filter = filterOf(args);
    const row = filter ? rowsOf(rows).find(filter) : undefined;
    return shown(row ? cell(row, valueColumn) : undefined);
  }
  const [rows, matchColumn, matchValue, valueColumn] = params;
  const matchText = asText(matchValue);
  if (matchText === undefined) return FALLBACK;
  const { op } = hashOf(args);
  const row = rowsOf(rows).find((candidate) =>
    op === undefined
      ? asText(cell(candidate, matchColumn)) === matchText
      : compareCell(cell(candidate, matchColumn), op, matchValue),
  );
  return shown(row ? cell(row, valueColumn) : undefined);
}

/** A cell as the template shows it. */
function shown(value: unknown): string {
  return asText(value) || FALLBACK;
}

export const rowsHelpers = {
  sumRows: sumHelper,
  avgRows: avgHelper,
  minRows: minHelper,
  maxRows: maxHelper,
  countRows: countHelper,
  pickRow: pickHelper,
};

export const rowExpressionHelpers = {
  cond: condHelper,
  allOf: allOfHelper,
  anyOf: anyOfHelper,
  rowLiteral: rowLiteralHelper,
};
