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

function asText(value: unknown): string | undefined {
  return typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
    ? String(value)
    : undefined;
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
function numbersOf(rows: unknown, column: unknown): number[] {
  return rowsOf(rows)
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
  return String(numbersOf(rows, column).reduce((total, n) => total + n, 0));
}

export function avgHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  if (numbers.length === 0) return FALLBACK;
  return String(numbers.reduce((total, n) => total + n, 0) / numbers.length);
}

export function minHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  if (numbers.length === 0) return FALLBACK;
  return String(
    numbers.reduce((minimum, n) => Math.min(minimum, n), Number.POSITIVE_INFINITY),
  );
}

export function maxHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  if (numbers.length === 0) return FALLBACK;
  return String(
    numbers.reduce((maximum, n) => Math.max(maximum, n), Number.NEGATIVE_INFINITY),
  );
}

/** The number of rows; with a column, of rows where it is not blank. */
export function countHelper(...args: unknown[]): string {
  const [rows, ...columns] = argsOf(args);
  const all = rowsOf(rows);
  if (columns.length === 0) return String(all.length);
  return String(all.filter((row) => !isBlank(cell(row, columns[0]))).length);
}

/** The value column of the first row whose match column equals the value. */
export function pickHelper(...args: unknown[]): string {
  const [rows, matchColumn, matchValue, valueColumn] = argsOf(args);
  const matchText = asText(matchValue);
  if (matchText === undefined) return FALLBACK;
  const row = rowsOf(rows).find(
    (candidate) => asText(cell(candidate, matchColumn)) === matchText,
  );
  const value = row ? asText(cell(row, valueColumn)) : undefined;
  return value || FALLBACK;
}

export const rowsHelpers = {
  sumRows: sumHelper,
  avgRows: avgHelper,
  minRows: minHelper,
  maxRows: maxHelper,
  countRows: countHelper,
  pickRow: pickHelper,
};
