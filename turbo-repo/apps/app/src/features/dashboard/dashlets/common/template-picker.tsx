"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import {
  HiOutlineCalculator,
  HiOutlineMagnifyingGlass,
  HiOutlineTableCells,
} from "react-icons/hi2";
import { Button } from "flowbite-react";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { createTemplateContext } from "@microboxlabs/miot-dashboard-ui/templates";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { useOptionalDashboard } from "../../context/dashboard-context";
import { SettingsSelect } from "./settings-select";
import { DeleteItemButton } from "./delete-item-button";
import { SuggestionInput } from "./suggestion-input";
import {
  SETTINGS_FIELDS_SURFACE_CLASS,
  SETTINGS_WELL_CLASS,
  SettingsList,
} from "./settings-layout";
import { useSettingsRowsSource } from "./settings-rows-source";
import { categoriesIn, columnsIn, useSourceRows } from "./source-rows";
import { resolveHandlebarsField } from "./use-handlebars-templates";
import {
  CALC_FUNCTIONS,
  EMPTY_CHOICE,
  TEMPLATE_FORMATS,
  buildTemplate,
  isCompleteChoice,
  parseTemplate,
  ROW_COMPARE_OPS,
  type RowCompareOp,
  type TemplateChoice,
  type TemplateCondition,
} from "./template-builder";

const KEY = "dashboard.settings.templatePicker";

/** No source: the rows hook stays idle (nothing to read or fetch). */
const NO_SOURCE = {
  dataMode: "none",
  rowsJson: "",
  pgrestFunctionName: "",
  pgrestHttpMethod: "POST" as const,
  pgrestParams: [],
};

interface TemplatePickerPanelProps {
  value: string;
  columns: readonly string[];
  dictionary: I18nRecord;
  onInsert: (template: string) => void;
}

type PickerCondition = TemplateCondition & { id: number };
type PickerChoice = Omit<TemplateChoice, "conditions"> & {
  conditions: PickerCondition[];
};

/**
 * What the value is: a column, a calculation over every row, or one row's
 * value found by another column; then its format. Shows the result on the
 * dashlet's data and writes the `{{…}}` expression into the field.
 */
function TemplatePickerPanel({
  value,
  columns: knownColumns,
  dictionary,
  onInsert,
}: Readonly<TemplatePickerPanelProps>) {
  const t = (key: string) => trDynamic(`${KEY}.${key}`, dictionary);
  const parsed = useMemo(() => parseTemplate(value), [value]);
  const [choice, setChoice] = useState<PickerChoice>(() => {
    const initial = parsed ?? { ...EMPTY_CHOICE, column: knownColumns[0] ?? "" };
    return {
      ...initial,
      conditions: initial.conditions.map((condition, id) => ({
        ...condition,
        id,
      })),
    };
  });
  const nextConditionId = useRef(choice.conditions.length);
  const set = (patch: Partial<PickerChoice>) =>
    setChoice((prev) => ({ ...prev, ...patch }));

  const source = useSettingsRowsSource();
  const { rows, loading } = useSourceRows(source ?? NO_SOURCE);
  const columns = rows.length > 0 ? columnsIn(rows) : [...knownColumns];
  const columnOptions = [
    { value: "", label: t("chooseColumn"), disabled: true },
    ...columns.map((c) => ({ value: c, label: c })),
  ];
  const newCondition = (): PickerCondition => ({
    id: nextConditionId.current++,
    column: columns[0] ?? "",
    op: "eq",
    value: "",
  });
  const addCondition = () => {
    const condition = newCondition();
    setChoice((prev) => ({
      ...prev,
      conditions: [...prev.conditions, condition],
    }));
  };

  const complete = isCompleteChoice(choice);
  const template = complete ? buildTemplate(choice) : "";
  // Replace the field when it is empty or one picked expression; else add.
  const replaces = value.trim() === "" || parsed !== null;
  let preview: string | null = null;
  if (complete && rows.length > 0) {
    preview = resolveHandlebarsField(
      template,
      createTemplateContext({ row: rows[0], rows, filters: {} })
    );
  }

  const columnSelect = (
    current: string,
    onChange: (column: string) => void,
    label: string
  ) => (
    <SettingsSelect
      ariaLabel={label}
      value={current}
      onChange={onChange}
      options={columnOptions}
    />
  );

  return (
    <div className="text-left">
      {/* What is being built, and what the chosen kind does */}
      <div className="flex items-center gap-2.5 border-b border-gray-200 px-3 py-2.5 dark:border-gray-600">
        <span
          aria-hidden
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-500/15 font-serif text-base text-primary-600 italic dark:text-primary-400"
        >
          ƒ
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-gray-900 dark:text-white">
            {t("title")}
          </p>
          <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">
            {t(`${choice.mode}Desc`)}
          </p>
        </div>
      </div>

      <div className="space-y-2 p-3">
        <SegmentedControl
          kind="radio"
          size="sm"
          fill
          label={t("mode")}
          value={choice.mode}
          onChange={(mode) =>
            set(
              mode === "lookup" && choice.conditions.length === 0
                ? { mode, conditions: [newCondition()] }
                : { mode }
            )
          }
          className={SETTINGS_WELL_CLASS}
          options={[
            {
              key: "column",
              label: t("modeColumn"),
              icon: HiOutlineTableCells,
            },
            { key: "calc", label: t("modeCalc"), icon: HiOutlineCalculator },
            {
              key: "lookup",
              label: t("modeLookup"),
              icon: HiOutlineMagnifyingGlass,
            },
          ]}
        />

        {choice.mode === "column" && (
          <PickerRow label={t("column")}>
            {columnSelect(
              choice.column,
              (column) => set({ column }),
              t("column")
            )}
          </PickerRow>
        )}

        {choice.mode === "calc" && (
          <>
            <PickerRow label={t("function")}>
              <SettingsSelect
                ariaLabel={t("function")}
                value={choice.fn}
                onChange={(fn) => set({ fn })}
                options={CALC_FUNCTIONS.map((fn) => ({
                  value: fn,
                  label: t(`fn.${fn}`),
                }))}
              />
            </PickerRow>
            {choice.fn !== "countRows" && (
              <PickerRow label={t("column")}>
                {columnSelect(
                  choice.column,
                  (column) => set({ column }),
                  t("column")
                )}
              </PickerRow>
            )}
            <ConditionList
              choice={choice}
              onChange={set}
              onAdd={addCondition}
              columnOptions={columnOptions}
              rows={rows}
              t={t}
            />
          </>
        )}

        {choice.mode === "lookup" && (
          <>
            <PickerRow label={t("show")}>
              {columnSelect(
                choice.valueColumn,
                (valueColumn) => set({ valueColumn }),
                t("show")
              )}
            </PickerRow>
            <ConditionList
              choice={choice}
              onChange={set}
              onAdd={addCondition}
              columnOptions={columnOptions}
              rows={rows}
              t={t}
            />
          </>
        )}

        <PickerRow label={t("format")}>
          <SettingsSelect
            ariaLabel={t("format")}
            value={choice.format}
            onChange={(format) => set({ format })}
            options={TEMPLATE_FORMATS.map((format) => ({
              value: format,
              label: t(`formats.${format}`),
            }))}
          />
        </PickerRow>

        {/* The result on the data, over the expression that gives it */}
        {/* Output, not a field: no well, just its outline. */}
        <div className="rounded-lg border border-gray-200 dark:border-gray-600">
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-[10px] font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
              {t("result")}
            </span>
            <span
              className={
                preview === null
                  ? "truncate text-xs text-gray-400 dark:text-gray-500"
                  : "truncate text-lg font-semibold text-gray-900 tabular-nums dark:text-white"
              }
            >
              {previewText(preview, complete, loading, source !== undefined, t)}
            </span>
          </div>
          <code
            title={template}
            className="block truncate border-t border-dashed border-gray-200 px-3 py-1.5 font-mono text-[11px] text-gray-500 dark:border-gray-600 dark:text-gray-400"
          >
            {template || "{{ … }}"}
          </code>
        </div>

        <Button
          size="sm"
          // Plain gray until the choice is complete, then the blue.
          className="w-full disabled:bg-gray-200 disabled:text-gray-500 disabled:opacity-100 dark:disabled:bg-gray-600 dark:disabled:text-gray-400"
          disabled={!complete}
          title={replaces ? undefined : t("appendsHint")}
          onClick={() =>
            onInsert(replaces ? template : `${value.trimEnd()} ${template}`)
          }
        >
          {replaces ? t("apply") : t("append")}
        </Button>
      </div>
    </div>
  );
}

/** The comparisons' symbols; "contains" has none, so keeps its word. */
const OP_SYMBOLS: Partial<Record<RowCompareOp, string>> = {
  eq: "=",
  ne: "≠",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
};

interface ConditionListProps {
  choice: PickerChoice;
  onChange: (patch: Partial<PickerChoice>) => void;
  onAdd: () => void;
  columnOptions: { value: string; label: string }[];
  rows: readonly Record<string, unknown>[];
  t: (key: string) => string;
}

/**
 * The conditions rows must pass, as the drawer's lists: one row per
 * condition with its delete, a dashed add, and once there are several,
 * whether all of them or any one must pass.
 */
function ConditionList({
  choice,
  onChange,
  onAdd,
  columnOptions,
  rows,
  t,
}: Readonly<ConditionListProps>) {
  const { conditions } = choice;
  const replace = (id: number, next: TemplateCondition) =>
    onChange({
      conditions: conditions.map((c) => (c.id === id ? { ...next, id } : c)),
    });
  const remove = (id: number) =>
    onChange({ conditions: conditions.filter((c) => c.id !== id) });
  return (
    <div className="space-y-2">
      {conditions.length > 1 && (
        <SegmentedControl
          kind="radio"
          size="sm"
          fill
          label={t("match")}
          value={choice.match}
          onChange={(match) => onChange({ match })}
          className={SETTINGS_WELL_CLASS}
          options={[
            { key: "all", label: t("matchAll") },
            { key: "any", label: t("matchAny") },
          ]}
        />
      )}
      <SettingsList
        title={t("onlyRowsWhere")}
        count={conditions.length}
        addLabel={t("addCondition")}
        onAdd={onAdd}
      >
        {conditions.map((condition) => (
          <li key={condition.id} className="flex items-center gap-1.5 p-2">
            <ConditionFields
              {...condition}
              onChange={(next) => replace(condition.id, next)}
              columnOptions={columnOptions}
              rows={rows}
              t={t}
              labeled={false}
            />
            <DeleteItemButton
              onClick={() => remove(condition.id)}
              ariaLabel={t("removeCondition")}
            />
          </li>
        ))}
      </SettingsList>
    </div>
  );
}

interface ConditionFieldsProps extends TemplateCondition {
  /** "Donde" over the fields; off in a list, whose header names them. */
  labeled?: boolean;
  onChange: (condition: TemplateCondition) => void;
  columnOptions: { value: string; label: string }[];
  rows: readonly Record<string, unknown>[];
  t: (key: string) => string;
}

/**
 * A row condition: "Donde" over one line of [column] [op] [value]. The value is
 * typed (any text or number), with the column's values in the data offered
 * as it is typed.
 */
function ConditionFields({
  column,
  op,
  value,
  onChange,
  columnOptions,
  rows,
  t,
  labeled = true,
}: Readonly<ConditionFieldsProps>) {
  const update = (patch: Partial<TemplateCondition>) =>
    onChange({ column, op, value, ...patch });
  const values = categoriesIn(rows, column);
  return (
    <div className="min-w-0 flex-1 space-y-1">
      {labeled && (
        <span className="block text-xs text-gray-500 dark:text-gray-400">
          {t("where")}
        </span>
      )}
      <div className="flex min-w-0 gap-1.5">
        <SettingsSelect
          className="min-w-0 flex-1"
          ariaLabel={t("whereColumn")}
          value={column}
          onChange={(next) => update({ column: next, value: "" })}
          options={columnOptions}
        />
        <SettingsSelect
          className="shrink-0"
          ariaLabel={t("operator")}
          value={op}
          onChange={(next) => update({ op: next })}
          // The symbol in the field, its words in the menu.
          options={ROW_COMPARE_OPS.map((o) => ({
            value: o,
            label: t(`ops.${o}`),
            shortLabel: OP_SYMBOLS[o] ?? t(`ops.${o}`),
          }))}
        />
        {/* Typed freely; the column's values in the data are suggested. */}
        <SuggestionInput
          className="min-w-0 flex-1"
          ariaLabel={t("compareValue")}
          value={value}
          onChange={(next) => update({ value: next })}
          placeholder={t("typeValue")}
          suggestions={values}
        />
      </div>
    </div>
  );
}

/** A picker setting: its name on the left, its control on the right. */
function PickerRow({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-gray-500 dark:text-gray-400">{label}</span>
      {children}
    </div>
  );
}

function previewText(
  preview: string | null,
  complete: boolean,
  loading: boolean,
  hasSource: boolean,
  t: (key: string) => string
): string {
  if (preview !== null) return preview || "—";
  if (!complete) return t("incomplete");
  if (loading) return t("loading");
  return hasSource ? t("noRows") : t("noSource");
}

interface TemplatePickerProps {
  value: string;
  onChange: (value: string) => void;
  /** The data's columns, while its rows are not at hand. */
  columns: readonly string[];
}

/**
 * The ƒ button of a template field: opens, to its left (over the drawer and
 * the dashboard), a panel that builds the field's `{{…}}`
 * value from the dashlet's data instead of typing it. It floats on the page
 * (portal, fixed), so neither the drawer's edges nor its scroll cut it; it
 * goes below the button only when there is no room on the left.
 */
export function TemplatePicker({
  value,
  onChange,
  columns,
}: Readonly<TemplatePickerProps>) {
  const { dictionary } = useOptionalDashboard();
  const [open, setOpen] = useState(false);
  const label = trDynamic(`${KEY}.open`, dictionary ?? {});
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    strategy: "fixed",
    placement: "left-start",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(12),
      flip({ fallbackPlacements: ["bottom-end", "top-end"], padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableWidth, availableHeight, elements }) {
          Object.assign(elements.floating.style, {
            maxWidth: `${Math.max(0, availableWidth)}px`,
            maxHeight: `${Math.max(0, availableHeight)}px`,
          });
        },
      }),
    ],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: "dialog" }),
  ]);

  return (
    <>
      <button
        ref={refs.setReference}
        type="button"
        aria-label={label}
        title={label}
        className={twMerge(
          "absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md font-serif text-sm text-gray-400 italic transition-colors hover:bg-primary-500/15 hover:text-primary-600 dark:text-gray-500 dark:hover:text-primary-400",
          open && "bg-primary-500/15 text-primary-600 dark:text-primary-400"
        )}
        {...getReferenceProps()}
      >
        ƒ
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              // Above the drawer (z 800) and a step lighter than it; with the
              // drawer's field look, since it is rendered outside it.
              className={`z-[900] w-[28rem] overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-600 dark:bg-gray-700 ${SETTINGS_FIELDS_SURFACE_CLASS}`}
              {...getFloatingProps({
                // Escape closes the panel, not the drawer under it.
                onKeyDown: (event) => {
                  if (event.key === "Escape") event.stopPropagation();
                },
                // The drawer closes on clicks that reach its backdrop.
                onMouseDown: (event) => event.stopPropagation(),
                onClick: (event) => event.stopPropagation(),
              })}
            >
              <TemplatePickerPanel
                value={value}
                columns={columns}
                dictionary={dictionary ?? {}}
                onInsert={(template) => {
                  onChange(template);
                  setOpen(false);
                }}
              />
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
