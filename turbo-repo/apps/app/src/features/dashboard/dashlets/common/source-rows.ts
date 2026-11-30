"use client";

import { useMemo } from "react";
import { useDashletData } from "./use-dashlet-data";
import {
  fromPgrestParamItems,
  type PgrestHttpMethod,
  type PgrestParam,
  type PgrestParamItem,
} from "./pgrest-types";

/** The distinct values of a column, in the order they first appear. */
export function categoriesIn(
  rows: readonly Record<string, unknown>[],
  column: string
): string[] {
  if (!column) return [];
  const names = rows
    .map((row) => row[column])
    .filter((v): v is string | number =>
      ["string", "number"].includes(typeof v)
    )
    .map(String)
    .filter((name) => name.trim() !== "");
  return [...new Set(names)];
}

/** The static rows being edited, or none while their JSON is invalid. */
function parseStaticRows(rowsJson: string): Record<string, unknown>[] {
  try {
    const rows: unknown = JSON.parse(rowsJson);
    return Array.isArray(rows)
      ? rows.filter(
          (row): row is Record<string, unknown> =>
            row !== null && typeof row === "object" && !Array.isArray(row)
        )
      : [];
  } catch {
    return [];
  }
}

/** The columns of the rows, in the order they first appear. */
export function columnsIn(rows: readonly Record<string, unknown>[]): string[] {
  return [...new Set(rows.flatMap((row) => Object.keys(row)))];
}

/** Where a dashlet's rows come from, as currently set in its settings. */
export interface RowsSource {
  dataMode: string;
  /** The static rows' JSON (an array of rows, or one row). */
  rowsJson: string;
  pgrestFunctionName: string;
  pgrestHttpMethod: PgrestHttpMethod;
  pgrestParams: PgrestParamItem[];
  dataSourceId?: string;
  plannerVariableName?: string;
}

/**
 * The rows of a dashlet's data as its settings stand (saved or not): the
 * static JSON, or fetched from its provider or planner variable. Runs only
 * while the component using it is shown.
 */
export function useSourceRows(source: RowsSource) {
  const isStatic = source.dataMode === "static";
  // A stable params array, so the fetch only reruns when they change.
  const paramsKey = JSON.stringify(fromPgrestParamItems(source.pgrestParams));
  const params = useMemo(
    () => JSON.parse(paramsKey) as PgrestParam[],
    [paramsKey]
  );
  const remote = useDashletData({
    dataMode: source.dataMode,
    pgrestFunctionName: source.pgrestFunctionName,
    pgrestHttpMethod: source.pgrestHttpMethod,
    pgrestParams: params,
    dataSourceId: source.dataSourceId,
    plannerVariableName: source.plannerVariableName,
  });
  const staticRows = useMemo(
    () => (isStatic ? parseStaticRows(source.rowsJson) : []),
    [isStatic, source.rowsJson]
  );
  return {
    rows: isStatic ? staticRows : remote.rows,
    loading: !isStatic && remote.loading,
  };
}
