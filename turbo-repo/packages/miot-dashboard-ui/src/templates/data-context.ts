import { buildDataProviderContext } from "./engine";

function isTemplateRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseTemplateEntries(json?: string): unknown[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

/** Static templates use one object, or the first object in an array of rows. */
export function parseTemplateRow(
  json?: string,
): Record<string, unknown> | undefined {
  const [row] = parseTemplateEntries(json);
  return isTemplateRow(row) ? row : undefined;
}

export function parseTemplateRows(json?: string): Record<string, unknown>[] {
  return parseTemplateData(json).rows;
}

export function parseTemplateData(json?: string) {
  const entries = parseTemplateEntries(json);
  const first = entries[0];
  return {
    row: isTemplateRow(first) ? first : undefined,
    rows: entries.filter(isTemplateRow),
  };
}

/**
 * Reserved namespaces cannot be replaced by fields in a query/static row.
 * `row` is the first row; `rows`, when given, all of them (for the row
 * helpers: `{{sumRows rows "total"}}`, `{{pickRow rows "estado" "x" "total"}}`).
 */
export function createTemplateContext({
  row,
  rows,
  filters,
  dataProvider,
}: {
  row?: Readonly<Record<string, unknown>>;
  rows?: readonly Readonly<Record<string, unknown>>[];
  filters: Readonly<Record<string, string>>;
  dataProvider?: readonly { key: string; value: string }[];
}): Record<string, unknown> {
  return {
    ...row,
    ...(row ? { row } : {}),
    ...(rows ? { rows } : {}),
    ...(dataProvider ? buildDataProviderContext(dataProvider) : {}),
    filter: filters,
  };
}

/** Uses the host's isolated engine; output keys are ordinary own properties. */
export function resolveTemplateFields(
  fields: Readonly<Record<string, string>>,
  context: Record<string, unknown>,
  engine: {
    resolveField(template: string, context: Record<string, unknown>): string;
  },
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, template]) => [
      key,
      engine.resolveField(template, context),
    ]),
  );
}
