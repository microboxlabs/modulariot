"use client";

import { Fragment, type ReactNode } from "react";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import FilteredCards, {
  type useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { EmptyRow } from "./integration-row";

export function IntegrationList<T>({
  layout,
  state,
  rowKey,
  emptyMessage,
  dict,
  children,
  ...catalog
}: Readonly<{
  layout: CatalogLayout;
  state: ReturnType<typeof useColumnFilterState>;
  rowKey: (row: T) => string;
  emptyMessage: string;
  dict: I18nRecord;
  children: (row: T) => ReactNode;
  label: string;
  columns: readonly BaseTableColumn<T>[];
  rows: readonly T[];
  dictionary: I18nRecord;
}>) {
  if (layout === "list") {
    return (
      <BaseTable
        {...catalog}
        rowKey={rowKey}
        emptyLabel={emptyMessage}
        controlled={state}
      />
    );
  }

  if (catalog.rows.length === 0) return <EmptyRow message={emptyMessage} />;

  return (
    <FilteredCards
      {...catalog}
      state={state}
      noMatches={<EmptyRow message={tr("filters.noMatches", dict)} />}
    >
      {(shown) => (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((row) => (
            <Fragment key={rowKey(row)}>{children(row)}</Fragment>
          ))}
        </div>
      )}
    </FilteredCards>
  );
}
