"use client";

import type { ReactNode } from "react";
import { useCallback } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { TableColumn } from "./column-types";
import { buildCsvContent, downloadCsv } from "./export-csv";
import { ExportDropdown } from "./export-dropdown";

type ResolveValueFn = (
  key: string,
  row: Record<string, string>,
  rowIdx: number,
  totalRows: number
) => string;

type ResolveLabelFn = (key: string) => string;

export interface DashletTitleBarData {
  title: string;
  showRowCount: boolean;
  showExport: boolean;
  columns: TableColumn[];
  displayRows: Record<string, string>[];
  resolveValue: ResolveValueFn;
  resolveLabel: ResolveLabelFn;
  dictionary: I18nRecord;
}

interface DashletTitleBarProps extends DashletTitleBarData {
  /** Rendered text for the row count (each dashlet uses different i18n keys). */
  rowCountLabel: ReactNode;
  /** Shown right after the title, e.g. how many rows the filters leave. */
  titleAside?: ReactNode;
}

export function DashletTitleBar({
  title,
  showRowCount,
  showExport,
  rowCountLabel,
  columns,
  displayRows,
  resolveValue,
  resolveLabel,
  dictionary,
  titleAside,
}: Readonly<DashletTitleBarProps>) {
  const handleExportCsv = useCallback(() => {
    const csv = buildCsvContent(columns, displayRows, resolveValue, resolveLabel);
    downloadCsv(csv, `${title}.csv`);
  }, [columns, displayRows, resolveValue, resolveLabel, title]);

  return (
    <div className="flex shrink-0 items-start justify-between">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-xl font-bold text-gray-900 dark:text-white">
          {title}
        </h3>
        {titleAside}
      </div>
      <div className="flex items-center gap-2">
        {showRowCount && (
          <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">
            {rowCountLabel}
          </span>
        )}
        {showExport && displayRows.length > 0 && (
          <ExportDropdown
            ariaLabel={tr("dashboard.settings.exportCsv", dictionary)}
            csvLabel="CSV"
            onExportCsv={handleExportCsv}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Helper to collect the common props shared by every dashlet that
 * uses DashletTitleBar, so the call-site stays one-liner + rowCountLabel.
 */
export function buildTitleBarData(opts: {
  title: string;
  showRowCount: boolean;
  showExport: boolean;
  columns: TableColumn[];
  displayRows: Record<string, string>[];
  resolveValue: ResolveValueFn;
  resolveLabel: ResolveLabelFn;
  dictionary: I18nRecord;
}): DashletTitleBarData {
  return opts;
}
