"use client";

import { useMemo } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  CategoryColorsList,
  categoriesIn,
  columnsIn,
  useCategoryColors,
  useSourceRows,
  type RowsSource,
} from "../common/category-colors-editor";
import { SettingsSelect } from "../common/settings-select";
import { FieldRow } from "../common/settings-layout";

interface StackedDataFieldsProps {
  source: RowsSource;
  labelColumn: string;
  valueColumn: string;
  onLabelColumnChange: (column: string) => void;
  onValueColumnChange: (column: string) => void;
  categoryColors: ReturnType<typeof useCategoryColors>;
  dictionary: I18nRecord;
}

/**
 * Stacked Stat's categories from its data: the column naming each one and
 * the column with its value, picked from the query's columns, then the
 * categories' fixed colors, picked from the query's categories.
 */
export function StackedDataFields({
  source,
  labelColumn,
  valueColumn,
  onLabelColumnChange,
  onValueColumnChange,
  categoryColors,
  dictionary,
}: Readonly<StackedDataFieldsProps>) {
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const { rows, loading } = useSourceRows(source);
  const columns = useMemo(() => {
    // Keep a saved column listed even while the data lacks it.
    const found = columnsIn(rows);
    const saved = [labelColumn, valueColumn].filter(
      (column) => column && !found.includes(column)
    );
    return [...found, ...new Set(saved)].map((column) => ({
      value: column,
      label: column,
    }));
  }, [rows, labelColumn, valueColumn]);
  const categories = useMemo(
    () => categoriesIn(rows, labelColumn),
    [rows, labelColumn]
  );
  const placeholder = loading
    ? t("loadingColumns")
    : tr(
        columns.length === 0
          ? "dashboard.dashlets.chart.noColumnsDetected"
          : "dashboard.dashlets.chart.selectPlaceholder",
        dictionary
      );

  return (
    <>
      <FieldRow label={t("fieldCategory")}>
        <SettingsSelect
          ariaLabel={t("categoryColumn")}
          value={labelColumn}
          onChange={onLabelColumnChange}
          placeholder={placeholder}
          options={columns}
        />
      </FieldRow>
      <FieldRow label={t("fieldValue")}>
        <SettingsSelect
          ariaLabel={t("valueColumn")}
          value={valueColumn}
          onChange={onValueColumnChange}
          placeholder={placeholder}
          options={columns}
        />
      </FieldRow>
      <CategoryColorsList
        state={categoryColors}
        categories={categories}
        loading={loading}
        dictionary={dictionary}
      />
    </>
  );
}
