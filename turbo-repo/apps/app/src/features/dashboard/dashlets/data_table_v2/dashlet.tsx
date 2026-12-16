"use client";
import "@microboxlabs/miot-dashboard-ui/styles.css";
import { TableCellValue } from "@microboxlabs/miot-dashboard-ui/react";
import BaseTable, {
  type BaseTableColumn,
  type BaseTableRowLink,
} from "@/features/common/components/base-table/base-table";

import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import type {
  DashletComponentProps,
  DashletLayoutDefaults,
} from "@/features/dashboard/dashlets/types";
import type {
  DataType,
  TableColumn,
  SortConfig,
} from "@/features/dashboard/dashlets/common/column-types";
import type { FilterConfig } from "@/features/dashboard/dashlets/common/filter-types";
import { HiOutlineInformationCircle } from "react-icons/hi2";
import { useColumnFilters } from "@/features/dashboard/dashlets/common/use-column-filters";
import type { ContextMenuItem } from "@/features/common/components/context-menu";
import {
  linkMenuItems,
  selectionLink,
  usableLink,
  type TableLink,
} from "./selection-actions";
import { SelectionBar } from "./selection-bar";
import {
  TableColumnFilter,
  type TableColumnFilterProps,
  ClearFiltersButton,
} from "@/features/dashboard/dashlets/common/table-column-filter";
import { useDashletData } from "@/features/dashboard/dashlets/common/use-dashlet-data";
import { useEffectiveRefreshInterval } from "../../hooks/use-effective-refresh-interval";
import { useCompiledColumns } from "@/features/dashboard/dashlets/common/use-compiled-columns";
import { useOptionalDashboard } from "@/features/dashboard/context/dashboard-context";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import Markdown from "react-markdown";

// ============================================================================
// Re-exports
// ============================================================================

export type {
  ColumnType,
  DataType,
  TableColumn,
  SortConfig,
} from "@/features/dashboard/dashlets/common/column-types";
export type {
  FilterItemConfig,
  FilterConfig,
} from "@/features/dashboard/dashlets/common/filter-types";
export type {
  PgrestParam,
  PgrestHttpMethod,
} from "@/features/dashboard/dashlets/common/pgrest-types";
export { normalizeFilterConfig } from "@/features/dashboard/dashlets/common/filter-helpers";
export { resolveDataProperty } from "@/features/dashboard/dashlets/common/handlebars-helpers";

import type {
  PgrestParam,
  PgrestHttpMethod,
} from "@/features/dashboard/dashlets/common/pgrest-types";
import type { ColorRulesConfig } from "@/features/dashboard/dashlets/common/color-rule-types";
import { findMatchingColor } from "@/features/dashboard/dashlets/common/color-rule-engine";
import { normalizeColorRulesConfig } from "@/features/dashboard/dashlets/common/color-rule-helpers";
import type {
  ActionsConfig,
  RowAction,
} from "@/features/dashboard/dashlets/common/action-types";
import {
  isSafeActionUrl,
  normalizeActionsConfig,
  normalizeRowActions,
} from "@/features/dashboard/dashlets/common/action-helpers";
import { resolveHandlebarsField } from "@/features/dashboard/dashlets/common/use-handlebars-templates";
import {
  DashletTitleBar,
  buildTitleBarData,
} from "@/features/dashboard/dashlets/common/dashlet-title-bar";

// ============================================================================
// Config & Defaults
// ============================================================================

export interface DashletConfig {
  title: string;
  showRowCount: boolean;
  /** Show dim vertical dividers between table columns */
  showColumnDividers?: boolean;
  /**
   * Column widths in px, keyed by column key. Set by resizing columns in edit
   * mode and shared by all users; view-mode resizes stay local to the viewer.
   * The last column is never stored — it always fills the remaining space.
   */
  columnWidths?: Record<string, number>;
  dataMode: "static" | "pgrest" | "planner";
  columns: TableColumn[];
  rows: Record<string, string>[];
  pgrestFunctionName: string;
  pgrestParams: PgrestParam[];
  pgrestHttpMethod: PgrestHttpMethod;
  filter: FilterConfig;
  sort: SortConfig;
  dataSourceId?: string;
  plannerVariableName?: string;
  rowColorRules?: ColorRulesConfig;
  actions?: ActionsConfig;
  /** Unified row actions: first = left-click, rest = right-click context menu */
  rowActions?: RowAction[];
  /**
   * Multiple selection: when enabled, rows have a box and Ctrl/⌘ and Shift
   * clicks select them; right-clicking the selection offers these links, each
   * built once from all the selected rows (`rows`, `count`), e.g.
   * `/report?ids={{join rows "id"}}`.
   */
  selectionActions?: ActionsConfig;
  /** Show the export dropdown in the title bar */
  showExport?: boolean;
  /** Alternate row background colors */
  striped?: boolean;
  /** @deprecated use rowActions instead */
  rowClickEnabled?: boolean;
  /** @deprecated use rowActions instead */
  rowClickLink?: string;
  /** @deprecated use rowActions instead */
  rowClickTarget?: "_self" | "_blank";
}

// ============================================================================
// Defaults
// ============================================================================

export const defaultColumns: TableColumn[] = [
  { key: "{{row.vehicle}}", label: "Vehículo", type: "text" },
  { key: "{{row.client}}", label: "Cliente", type: "text" },
  { key: "{{row.km}}", label: "KM Totales", type: "highlight" },
  { key: "{{row.system}}", label: "Sistema", type: "text" },
  { key: "{{row.status}}", label: "Estado", type: "badge" },
  { key: "{{row.alert}}", label: "Tipo de Alerta", type: "text" },
  { key: "{{row.duration}}", label: "Duración", type: "text" },
];

export const defaultRows: Record<string, string>[] = [
  {
    vehicle: "FL-2341\nPeugeot Partner",
    client: "Traza Logistics",
    km: "47,400 km",
    system: "DPF",
    status: "Crítico",
    alert: "Saturación DPF crítica",
    duration: "12 días",
  },
  {
    vehicle: "FL-1892\nMercedes Vito",
    client: "Logística Express",
    km: "38,900 km",
    system: "Motor",
    status: "Crítico",
    alert: "Temperatura elevada",
    duration: "8 días",
  },
  {
    vehicle: "FL-3456\nMitsubishi L200",
    client: "Constructora Andina S.A.",
    km: "61,200 km",
    system: "DPF",
    status: "Crítico",
    alert: "Presión diferencial alta",
    duration: "5 días",
  },
  {
    vehicle: "FL-4521\nVolkswagen Amarok",
    client: "Distribuciones FastGo",
    km: "23,400 km",
    system: "Alimentación",
    status: "Medio",
    alert: "Presión de combustible baja",
    duration: "3 días",
  },
];

export const defaultFilter: FilterConfig = {
  enabled: true,
  items: [{ column: "{{row.status}}", label: "Estado:" }],
};

export const defaultSort: SortConfig = {
  enabled: true,
  columns: ["{{row.status}}", "{{row.system}}", "{{row.duration}}"],
};

export const defaultConfig: DashletConfig & Record<string, unknown> = {
  title: "Data Table V2",
  showRowCount: true,
  showColumnDividers: true,
  dataMode: "static",
  columns: defaultColumns,
  rows: defaultRows,
  pgrestFunctionName: "",
  pgrestParams: [],
  pgrestHttpMethod: "POST",
  filter: defaultFilter,
  sort: defaultSort,
};

// ============================================================================
// Layout Defaults
// ============================================================================

export const layoutDefaults: DashletLayoutDefaults = {
  minW: 7,
  minH: 6,
};

export function getLayoutDefaults(): DashletLayoutDefaults {
  return layoutDefaults;
}

// ============================================================================
// Markdown tooltip (portal-based to escape overflow containers)
// ============================================================================

interface MarkdownTooltipProps {
  description: string;
  children: React.ReactNode;
}

function MarkdownTooltip({
  description,
  children,
}: Readonly<MarkdownTooltipProps>) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(false);
  const coordsRef = useRef({ top: 0, left: 0 });

  function show() {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    coordsRef.current = {
      top: rect.bottom,
      left: rect.left + rect.width / 2,
    };
    setVisible(true);
  }

  function hide() {
    hideTimer.current = setTimeout(() => {
      setVisible(false);
    }, 150);
  }

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  const clampToViewport = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const { top, left } = coordsRef.current;
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;

    const rect = el.getBoundingClientRect();
    const pad = 8;

    const halfW = rect.width / 2;
    let clampedLeft = left;
    if (left - halfW < pad) {
      clampedLeft = halfW + pad;
    } else if (left + halfW > window.innerWidth - pad) {
      clampedLeft = window.innerWidth - pad - halfW;
    }

    let clampedTop = top;
    if (top + rect.height > window.innerHeight - pad) {
      const triggerRect = triggerRef.current?.getBoundingClientRect();
      if (triggerRect) {
        clampedTop = triggerRect.top - rect.height;
      }
    }

    el.style.top = `${clampedTop}px`;
    el.style.left = `${clampedLeft}px`;
  }, []);

  return (
    <>
      <span
        ref={triggerRef}
        className="inline-flex"
        tabIndex={0}
        role="button"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </span>
      {visible &&
        createPortal(
          <div
            ref={clampToViewport}
            role="tooltip"
            className="fixed z-9999 w-max max-w-sm pt-1"
            style={{ transform: "translateX(-50%)" }}
            onMouseEnter={show}
            onMouseLeave={hide}
          >
            <div className="overflow-hidden rounded-md border border-gray-300 bg-gray-900 shadow-lg dark:border-gray-500 dark:bg-gray-800">
              <div
                className={[
                  "max-h-100 overscroll-none overflow-x-hidden overflow-y-auto",
                  "px-3 py-2 text-left text-sm text-white",
                  "[&_h1]:mb-2 [&_h1]:border-b [&_h1]:border-gray-500 [&_h1]:pb-1 [&_h1]:text-lg [&_h1]:font-bold",
                  "[&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:font-bold",
                  "[&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold",
                  "[&_p]:mb-2 [&_p]:last:mb-0",
                  "[&_br]:block [&_br]:content-[''] [&_br]:mb-1",
                  "[&_strong]:font-bold [&_em]:italic",
                  "[&_code]:rounded [&_code]:bg-gray-700 [&_code]:px-1 [&_code]:text-xs",
                  "[&_a]:underline [&_a]:text-blue-300",
                  "[&_ul]:mb-1 [&_ul]:list-disc [&_ul]:pl-4",
                  "[&_ol]:mb-1 [&_ol]:list-decimal [&_ol]:pl-4",
                  "[&_li]:mb-0.5",
                  "[&_hr]:my-2 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-gray-400 dark:[&_hr]:border-gray-500",
                  "[&_blockquote]:mb-1 [&_blockquote]:border-l-2 [&_blockquote]:border-gray-500 [&_blockquote]:pl-2 [&_blockquote]:italic [&_blockquote]:text-gray-300",
                  "[&_pre]:mb-1 [&_pre]:rounded [&_pre]:bg-gray-700 [&_pre]:p-2 [&_pre]:text-xs",
                  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
                ].join(" ")}
                style={{ overflowWrap: "break-word", wordBreak: "break-word" }}
              >
                <Markdown>{description}</Markdown>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

// ============================================================================
// Rows, cells and actions on the base table
// ============================================================================

type Row = Record<string, string>;

function renderFilterHeader(
  {
    leading,
    isLast,
  }: Parameters<NonNullable<BaseTableColumn<Row>["header"]>>[0],
  reset: number,
  props: TableColumnFilterProps
) {
  return (
    <TableColumnFilter
      key={reset}
      {...props}
      leading={leading}
      align={isLast ? "right" : "left"}
    />
  );
}

interface ResolvedRowAction {
  readonly action: RowAction;
  readonly href: string;
}

/** The palette's names, as the row colour rules may give them. */
const NAMED_COLORS: Record<string, string> = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#a855f7",
  gray: "#6b7280",
};

/** A rule's colour as a tint of the row, or nothing for an unknown colour. */
export function rowTint(color: string | null | undefined) {
  if (!color) return undefined;
  let hex: string | undefined = Object.hasOwn(NAMED_COLORS, color)
    ? NAMED_COLORS[color]
    : undefined;
  if (!hex && /^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(color)) {
    hex = color.startsWith("#") ? color : `#${color}`;
  }
  return hex
    ? { backgroundColor: `color-mix(in srgb, ${hex} 12%, transparent)` }
    : undefined;
}

/** "47,400 km" → 47400, for the order; text that is no number stays text. */
function numberValue(text: string): number | string {
  if (text.trim() && Number.isFinite(Number(text))) return Number(text);
  const parsed = Number.parseFloat(text.replaceAll(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : text;
}

/** "18 elementos", or "12 de 18 elementos" while the filters hide some. */
function rowCountText(
  shown: number,
  total: number,
  filtering: boolean,
  dictionary: I18nRecord
): string {
  if (filtering) {
    return trDynamic("dashboard.settings.shownOfTotalItems", dictionary, {
      shown: String(shown),
      total: String(total),
    });
  }
  return trDynamic(
    shown === 1
      ? "dashboard.settings.totalItemsSingular"
      : "dashboard.settings.totalItems",
    dictionary,
    { count: String(shown) }
  );
}

/** Menu groups one after the other, a divider over each but the first. */
function menuGroups(groups: readonly ContextMenuItem[][]): ContextMenuItem[] {
  const items: ContextMenuItem[] = [];
  for (const group of groups) {
    group.forEach((item, index) =>
      items.push({ ...item, separated: index === 0 && items.length > 0 })
    );
  }
  return items;
}

/** A row action the table can follow: a safe link, here or in a new tab. */
function isUsable(
  item: ResolvedRowAction | undefined
): item is ResolvedRowAction {
  return Boolean(
    item?.action.method === "goto" &&
    (item.action.target === "_self" || item.action.target === "_blank") &&
    isSafeActionUrl(item.href)
  );
}

// ============================================================================
// Component
// ============================================================================

export function Dashlet({ widget }: Readonly<DashletComponentProps>) {
  const { dictionary, editMode, updateWidgetConfig } = useOptionalDashboard();
  const config = widget.config as unknown as DashletConfig;
  const {
    title = defaultConfig.title,
    showRowCount = defaultConfig.showRowCount,
    dataMode = defaultConfig.dataMode,
    columns = defaultColumns,
    sort = defaultSort,
    rows: staticRows = defaultRows,
    pgrestFunctionName = "",
    pgrestParams = [],
    pgrestHttpMethod = "POST",
    dataSourceId,
    plannerVariableName,
    showExport = true,
    striped = false,
  } = config;
  const safeRowColorRules = useMemo(
    () =>
      normalizeColorRulesConfig(config.rowColorRules, {
        enabled: false,
        rules: [],
      }),
    [config.rowColorRules]
  );
  const safeActions = useMemo(
    () => normalizeActionsConfig(config.actions, { enabled: false, items: [] }),
    [config.actions]
  );
  const safeRowActions = useMemo(
    () => normalizeRowActions(config.rowActions),
    [config.rowActions]
  );

  // ── Data fetching ───────────────────────────────────────────────────────────
  const refreshIntervalMs = useEffectiveRefreshInterval(widget.config);
  const {
    rows: fetchedRows,
    loading,
    fetchError,
  } = useDashletData({
    dataMode,
    pgrestFunctionName,
    pgrestHttpMethod,
    pgrestParams,
    dataSourceId,
    plannerVariableName,
    refreshIntervalMs,
  });

  const allRows =
    dataMode === "pgrest" || dataMode === "planner" ? fetchedRows : staticRows;

  // ── Per-column filters, by each column's data type ─────────────────────────
  const {
    filters: columnFilters,
    filteredData: filteredRows,
    enumValues,
    resolvedDataTypes,
    setFilter: setColumnFilter,
    clearAllFilters: clearAllColumnFilters,
    activeFilterCount,
  } = useColumnFilters(allRows, columns);

  // ── Handlebars template compilation ────────────────────────────────────────
  const { resolveValue, resolveLabel, resolveType } = useCompiledColumns(
    columns,
    allRows.length
  );

  // The rows the table shows after its filters and order, for the count and
  // the export.
  const [displayRows, setDisplayRows] = useState<Row[]>(allRows);
  const onVisibleRowsChange = useCallback(
    (rows: readonly Row[]) => setDisplayRows([...rows]),
    []
  );

  // Templates such as {{@index}} read a row's place among all of them.
  const positions = useMemo(
    () => new Map(allRows.map((row, index) => [row, index])),
    [allRows]
  );
  const cell = useCallback(
    (key: string, row: Row) =>
      resolveValue(key, row, positions.get(row) ?? 0, allRows.length),
    [resolveValue, positions, allRows.length]
  );

  const [filterReset, setFilterReset] = useState(0);
  const tableColumns = useMemo<BaseTableColumn<Row>[]>(
    () =>
      columns.map((column) => {
        const dataType: DataType = resolvedDataTypes[column.key] ?? "text";
        const label = resolveLabel(column.key);
        return {
          key: column.key,
          label,
          value: (row) => {
            const text = cell(column.key, row);
            return dataType === "number" ? numberValue(text) : text;
          },
          render: (row) => (
            <span className="inline-flex max-w-full items-baseline gap-1">
              <TableCellValue
                value={cell(column.key, row)}
                type={
                  resolveType(
                    column.key,
                    row,
                    positions.get(row) ?? 0,
                    allRows.length
                  ) ?? column.type
                }
                colorMap={
                  column.colorRulesEnabled ? column.colorMap : undefined
                }
              />
              {column.decorator && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {column.decorator}
                </span>
              )}
            </span>
          ),
          header: (slot) =>
            renderFilterHeader(slot, filterReset, {
              columnKey: column.key,
              label,
              dataType,
              currentFilter: columnFilters[column.key],
              enumValues: enumValues[column.key] ?? [],
              onFilterChange: setColumnFilter,
              dictionary,
            }),
          sortable: sort.enabled && sort.columns.includes(column.key),
          description:
            column.descriptionEnabled && column.description ? (
              <MarkdownTooltip description={column.description}>
                <HiOutlineInformationCircle
                  aria-label={column.label}
                  className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500"
                />
              </MarkdownTooltip>
            ) : undefined,
        };
      }),
    [
      columns,
      filterReset,
      resolvedDataTypes,
      columnFilters,
      enumValues,
      setColumnFilter,
      dictionary,
      sort.enabled,
      sort.columns,
      resolveLabel,
      resolveType,
      cell,
      positions,
      allRows.length,
    ]
  );

  // ── Row actions: the first opens on click, the rest on right click ─────────
  const resolvedActions = useMemo(() => {
    const byRow = new Map<Row, readonly ResolvedRowAction[]>();
    if (!safeRowActions.length) return byRow;
    for (const row of allRows) {
      byRow.set(
        row,
        safeRowActions.map((action) => ({
          action,
          href: resolveHandlebarsField(action.link, { ...row, row }),
        }))
      );
    }
    return byRow;
  }, [allRows, safeRowActions]);
  const menuItems = useCallback(
    (row: Row) => (resolvedActions.get(row) ?? []).slice(1).filter(isUsable),
    [resolvedActions]
  );
  const rowLink = useCallback(
    (row: Row): BaseTableRowLink | undefined => {
      const first = resolvedActions.get(row)?.[0];
      if (!isUsable(first)) return undefined;
      return {
        href: first.href,
        target: first.action.target as BaseTableRowLink["target"],
        label: first.action.name || undefined,
      };
    },
    [resolvedActions]
  );
  // The older "Acciones" list joins them in the right-click menu: actions
  // are only reached from there, with no button on the row.
  const legacyLinks = useCallback(
    (row: Row) =>
      safeActions.enabled
        ? safeActions.items.map((action) => ({
            name: action.name,
            href: resolveHandlebarsField(action.link, { ...row, row }),
            target: action.target,
          }))
        : [],
    [safeActions]
  );
  const hasMenus =
    (safeActions.enabled && safeActions.items.length > 0) ||
    allRows.some((row) => menuItems(row).length > 0);

  // ── Multiple selection, and actions on all the selected rows ───────────────
  const selectionActions = useMemo(
    () =>
      normalizeActionsConfig(config.selectionActions, {
        enabled: false,
        items: [],
      }),
    [config.selectionActions]
  );
  const multiSelect = selectionActions.enabled;
  const rowKey = useMemo(() => {
    const counts = new Map<string, number>();
    const identity = (row: Row) => String(row.id || row._id || "");
    for (const row of allRows) {
      const id = identity(row);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return (row: Row) => {
      const id = identity(row);
      return id.trim() && counts.get(id) === 1
        ? `id:${id}`
        : `index:${positions.get(row)}`;
    };
  }, [allRows, positions]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [previousRows, setPreviousRows] = useState(allRows);
  // Positional keys only identify rows within one data snapshot.
  if (previousRows !== allRows) {
    setPreviousRows(allRows);
    if (selected.size) {
      const present = new Set(allRows.map(rowKey));
      setSelected(
        new Set(
          [...selected].filter(
            (key) => key.startsWith("id:") && present.has(key)
          )
        )
      );
    }
  }
  // The selection's actions, as the rows': the first is its main one (a
  // button beside the title), the rest its secondary ones (⋮, right click).
  const selectionLinks = useCallback(
    (rows: readonly Row[]): TableLink[] =>
      selectionActions.items.map((action) => ({
        name: action.name,
        href: selectionLink(action.link, rows),
        target: action.target,
      })),
    [selectionActions.items]
  );
  const selectedRows = useMemo(
    () => allRows.filter((row) => selected.has(rowKey(row))),
    [allRows, selected, rowKey]
  );
  const [first, ...secondary] = useMemo(
    () => selectionLinks(selectedRows),
    [selectionLinks, selectedRows]
  );
  const selectionPrimary = first && usableLink(first) ? first : undefined;
  const selectionMenuItems = linkMenuItems(secondary, "selection");

  const contextMenuItems = useCallback(
    (_rows: readonly Row[], row: Row): ContextMenuItem[] => {
      const isSelected = multiSelect && selected.has(rowKey(row));
      const onSelection = isSelected ? selectionMenuItems : [];
      // On several rows, only what applies to all of them.
      if (isSelected && selectedRows.length > 1) return onSelection;
      // The main action stays on the click alone; the menu has the others,
      // the older "Acciones" list and, on a selected row, the selection's.
      const asLink = (item: ResolvedRowAction) => ({
        name: item.action.name,
        href: item.href,
        target: item.action.target,
      });
      return menuGroups([
        linkMenuItems(menuItems(row).map(asLink), "row"),
        linkMenuItems(legacyLinks(row), "legacy"),
        onSelection,
      ]);
    },
    [
      multiSelect,
      selectionMenuItems,
      selectedRows,
      menuItems,
      legacyLinks,
      selected,
      rowKey,
    ]
  );

  // ── Title bar data ──────────────────────────────────────────────────────────
  const titleBarData = buildTitleBarData({
    title,
    showRowCount,
    showExport,
    columns,
    displayRows,
    resolveValue: cell,
    resolveLabel,
    dictionary,
  });

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full flex-col gap-3">
      <DashletTitleBar
        {...titleBarData}
        rowCountLabel={
          <span className="text-xs font-light text-gray-400 dark:text-gray-500">
            {rowCountText(
              displayRows.length,
              allRows.length,
              activeFilterCount > 0,
              dictionary
            )}
            {multiSelect && selectedRows.length > 0 && (
              // Apart from the count by a gap, a shade stronger: no dot.
              <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">
                {trDynamic("dashboard.settings.selectedCount", dictionary, {
                  count: String(selectedRows.length),
                })}
              </span>
            )}
          </span>
        }
        titleAside={
          <>
            {multiSelect && selectedRows.length > 0 && (
              <SelectionBar
                primary={selectionPrimary}
                menuItems={selectionMenuItems}
                menuLabel={tr("common.table.selectedRows", dictionary, {
                  count: String(selectedRows.length),
                })}
                moreLabel={tr("dashboard.settings.selectionMore", dictionary)}
              />
            )}
            {activeFilterCount > 0 && (
              <ClearFiltersButton
                onClear={() => {
                  setFilterReset((version) => version + 1);
                  clearAllColumnFilters();
                }}
                dictionary={dictionary}
              />
            )}
          </>
        }
      />

      <div
        className={
          (config.showColumnDividers ?? true)
            ? "min-h-0 flex-1 [&_tr>*+*]:border-l [&_tr>*+*]:border-gray-200 dark:[&_tr>*+*]:border-gray-700"
            : "min-h-0 flex-1"
        }
      >
        <BaseTable
          label={title}
          columns={tableColumns}
          rows={filteredRows}
          rowKey={rowKey}
          dictionary={dictionary}
          loading={loading}
          error={fetchError}
          emptyLabel={
            activeFilterCount > 0 && allRows.length > 0
              ? tr("common.table.noMatches", dictionary)
              : tr("dashboard.settings.tableNoData", dictionary)
          }
          striped={striped}
          onVisibleRowsChange={onVisibleRowsChange}
          rowStyle={
            safeRowColorRules.enabled
              ? (row) =>
                  rowTint(
                    findMatchingColor(
                      safeRowColorRules.rules,
                      row,
                      resolveValue,
                      positions.get(row) ?? 0,
                      allRows.length
                    )
                  )
              : undefined
          }
          rowLink={safeRowActions.length ? rowLink : undefined}
          contextMenu={
            hasMenus || multiSelect
              ? {
                  label: ([row]) =>
                    row && selected.has(rowKey(row)) && selectedRows.length > 1
                      ? tr("common.table.selectedRows", dictionary, {
                          count: String(selectedRows.length),
                        })
                      : title,
                  items: contextMenuItems,
                  // The ⋮ on each row: the same menu, so it shows it acts.
                  button: tr("dashboard.settings.moreActions", dictionary),
                }
              : undefined
          }
          selection={
            multiSelect ? { selected, onChange: setSelected } : undefined
          }
          resizing={{
            savedWidths: config.columnWidths,
            editable: editMode,
            onCommit: (columnWidths) =>
              updateWidgetConfig(widget.id, { ...widget.config, columnWidths }),
            handleLabel: (column) =>
              tr("dashboard.settings.tableResizeColumn", dictionary, {
                column,
              }),
          }}
        />
      </div>
    </div>
  );
}
