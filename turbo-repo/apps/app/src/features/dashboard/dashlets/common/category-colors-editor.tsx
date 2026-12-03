"use client";

import { useMemo, useState } from "react";
import { TextInput } from "flowbite-react";
import { AdvancedColorPicker } from "@/features/common/components/advanced-color-picker";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { COLOR_PALETTES } from "../chart/chart-palettes";
import { DeleteItemButton } from "./delete-item-button";
import { SettingsSelect } from "./settings-select";
import { HelpTooltip } from "./settings-fields";
import { SETTINGS_SWATCH_CLASS, SettingsList } from "./settings-layout";
import { categoriesIn, useSourceRows, type RowsSource } from "./source-rows";

export {
  categoriesIn,
  columnsIn,
  useSourceRows,
  type RowsSource,
} from "./source-rows";

interface CategoryColorItem {
  _id: string;
  name: string;
  /** `#rrggbb` */
  color: string;
}

let nextId = 0;
const newId = () => `category-color-${++nextId}`;

function toItems(saved?: Record<string, string>): CategoryColorItem[] {
  return Object.entries(saved ?? {}).map(([name, color]) => ({
    _id: newId(),
    name,
    color,
  }));
}

/**
 * A pie's fixed colors by category name (`categoryColors` in its config):
 * the list being edited and what to save.
 */
export function useCategoryColors(saved?: Record<string, string>) {
  const [items, setItems] = useState(() => toItems(saved));
  const palette = COLOR_PALETTES.default;

  const add = (name = "") =>
    setItems((prev) => [
      ...prev,
      {
        _id: newId(),
        name,
        color: palette[prev.length % palette.length] ?? "#5470c6",
      },
    ]);
  const update = (id: string, patch: Partial<CategoryColorItem>) =>
    setItems((prev) =>
      prev.map((item) => (item._id === id ? { ...item, ...patch } : item))
    );
  const remove = (id: string) =>
    setItems((prev) => prev.filter((item) => item._id !== id));

  const colors = new Map<string, string>();
  const duplicateNames = new Set<string>();
  for (const { name, color } of items) {
    if (name.trim() === "") continue;
    if (colors.has(name)) duplicateNames.add(name);
    else colors.set(name, color);
  }
  const saveValue = colors.size > 0 ? Object.fromEntries(colors) : undefined;
  return { items, add, update, remove, duplicateNames, saveValue };
}

type CategoryColors = ReturnType<typeof useCategoryColors>;

export interface CategorySource extends RowsSource {
  /** The category column. */
  column: string;
}


interface CategoryNameFieldProps {
  value: string;
  /** Categories in the data that no other row has taken. */
  options: readonly string[];
  loading: boolean;
  errorId?: string;
  onChange: (name: string) => void;
  t: (key: string) => string;
}

/**
 * The category of a row: picked from the data's categories. Without any
 * (no data yet, or it failed to load) the name is typed instead.
 */
function CategoryNameField({
  value,
  options,
  loading,
  errorId,
  onChange,
  t,
}: Readonly<CategoryNameFieldProps>) {
  const label = t("categoryName");
  if (!loading && options.length === 0) {
    return (
      <TextInput
        sizing="sm"
        className="min-w-0 flex-1"
        placeholder={t("typeCategory")}
        aria-label={label}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  const missing = value !== "" && !options.includes(value);
  return (
    <SettingsSelect
      className="flex-1"
      ariaLabel={label}
      value={value}
      onChange={onChange}
      options={[
        ...(value === ""
          ? [{
              value: "",
              label: t(loading ? "loadingCategories" : "chooseCategory"),
              disabled: true,
            }]
          : []),
        ...(missing
          ? [{ value, label: `${value} · ${t("categoryNotInData")}` }]
          : []),
        ...options.map((name) => ({ value: name, label: name })),
      ]}
    />
  );
}

interface CategoryColorsListProps {
  state: CategoryColors;
  /** The categories in the data. */
  categories: readonly string[];
  loading: boolean;
  dictionary: I18nRecord;
}

/**
 * The list of a pie's fixed category colors: a category of the chart's data
 * and its color per row. Slices of categories not listed get a palette color
 * chosen by their name.
 */
export function CategoryColorsList({
  state,
  categories,
  loading,
  dictionary,
}: Readonly<CategoryColorsListProps>) {
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const taken = new Set(state.items.map((item) => item.name));
  const free = categories.filter((name) => !taken.has(name));

  return (
    <SettingsList
      title={t("categoryColors")}
      help={
        <HelpTooltip
          content={t("categoryColorsHelp")}
          label={t("categoryColors")}
        />
      }
      count={state.items.length}
      addLabel={t("addCategoryColor")}
      // A new row starts on the next category without a color.
      onAdd={() => state.add(free[0])}
    >
      {state.items.map((item) => {
        const errorId = state.duplicateNames.has(item.name)
          ? `${item._id}-duplicate`
          : undefined;
        return (
          <li key={item._id} className="space-y-1 p-2">
            <div className="flex items-center gap-2">
              <CategoryNameField
                value={item.name}
                options={categories.filter(
                  (name) => name === item.name || !taken.has(name)
                )}
                loading={loading}
                errorId={errorId}
                onChange={(name) => state.update(item._id, { name })}
                t={t}
              />
              <AdvancedColorPicker
                value={item.color.replace(/^#/, "")}
                onChange={(c) => state.update(item._id, { color: `#${c}` })}
                className={SETTINGS_SWATCH_CLASS}
                title={item.name || t("categoryName")}
              />
              <DeleteItemButton
                onClick={() => state.remove(item._id)}
                ariaLabel={t("removeCategoryColor")}
              />
            </div>
            {errorId && (
              <p id={errorId} role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t("duplicateCategoryColor")}
              </p>
            )}
          </li>
        );
      })}
    </SettingsList>
  );
}

interface CategoryColorsEditorProps {
  state: CategoryColors;
  source: CategorySource;
  dictionary: I18nRecord;
}

/** The category colors list, its categories read from the dashlet's data. */
export function CategoryColorsEditor({
  state,
  source,
  dictionary,
}: Readonly<CategoryColorsEditorProps>) {
  const { rows, loading } = useSourceRows(source);
  const categories = useMemo(
    () => categoriesIn(rows, source.column),
    [rows, source.column]
  );
  return (
    <CategoryColorsList
      state={state}
      categories={categories}
      loading={loading}
      dictionary={dictionary}
    />
  );
}
