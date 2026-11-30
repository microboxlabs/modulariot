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

function asText(value: unknown): string {
  if (isBlank(value) || typeof value === "object") return "";
  return String(value as string | number | boolean);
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
    .filter((value) => !isBlank(value) && typeof value !== "object")
    .map(Number)
    .filter(Number.isFinite);
}

/** A number as text, without float noise (0.1 + 0.2 is "0.3"). */
function show(n: number): string {
  return String(Number.parseFloat(n.toPrecision(12)));
}

export function sumHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  return show(numbersOf(rows, column).reduce((total, n) => total + n, 0));
}

export function avgHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  if (numbers.length === 0) return FALLBACK;
  return show(numbers.reduce((total, n) => total + n, 0) / numbers.length);
}

export function minHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  return numbers.length === 0 ? FALLBACK : show(Math.min(...numbers));
}

export function maxHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const numbers = numbersOf(rows, column);
  return numbers.length === 0 ? FALLBACK : show(Math.max(...numbers));
}

/** The number of rows; with a column, of rows where it is not blank. */
export function countHelper(...args: unknown[]): string {
  const [rows, column] = argsOf(args);
  const all = rowsOf(rows);
  if (column === undefined) return String(all.length);
  return String(all.filter((row) => !isBlank(cell(row, column))).length);
}

/** The value column of the first row whose match column equals the value. */
export function pickHelper(...args: unknown[]): string {
  const [rows, matchColumn, matchValue, valueColumn] = argsOf(args);
  const row = rowsOf(rows).find(
    (candidate) => asText(cell(candidate, matchColumn)) === asText(matchValue),
  );
  const value = row ? cell(row, valueColumn) : undefined;
  if (isBlank(value) || typeof value === "object") return FALLBACK;
  return String(value as string | number | boolean);
}

export const rowsHelpers = {
  sumRows: sumHelper,
  avgRows: avgHelper,
  minRows: minHelper,
  maxRows: maxHelper,
  countRows: countHelper,
  pickRow: pickHelper,
};
