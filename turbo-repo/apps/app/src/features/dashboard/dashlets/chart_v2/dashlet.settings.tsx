"use client";

import { useState, useMemo, useEffect } from "react";
import { Label } from "flowbite-react";
import type { DashletSettingsProps } from "../types";
import type {
  DashletConfig,
  ChartFamily,
  LegendAlign,
  LegendPosition,
  RepresentationConfig,
  RepresentationType,
  XAxisDateFormat,
} from "./dashlet";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  SettingsFieldGrid,
  HbTextField,
  HbTextareaField,
  ExpandableSection,
  SettingsToggleRow,
} from "../common/settings-fields";
import { ChartFamilyField, SeriesList, type SeriesItemConfig } from "./series-editor";
import { LegendField } from "./legend-field";
import { ClickActionsEditor } from "./click-actions-editor";
import {
  fromRowActionItems,
  normalizeRowActions,
  toRowActionItems,
  type RowActionItemWithId,
} from "@microboxlabs/miot-dashboard-ui/core";
import { PgrestDataTab, RowsJsonEditor } from "../common/pgrest-data-tab";
import { usePgrestSettingsState } from "../common/use-pgrest-settings-state";
import { fromPgrestParamItems } from "../common/pgrest-types";
import { buildSimplePgrestConfig } from "../common/pgrest-settings-helpers";
import { useActiveProviders } from "../common/use-active-providers";
import { type SimpleDataMode } from "../common/use-simple-pgrest-settings";
import { usePlannerContext } from "../../context/planner-context";
import { useChartColorSettings, ChartColorRulesEditor } from "../chart/value-color-rules";
import { SettingsSelect } from "../common/settings-select";
import {
  CategoryColorsEditor,
  useCategoryColors,
} from "../common/category-colors-editor";
import { useWidgetRefreshSettings } from "../common/use-widget-refresh-settings";
import { SettingsShell, buildStandardTabs } from "../common/settings-shell";
import { useSettingsDirty } from "../common/use-settings-dirty";

// ============================================================================
// Helpers
// ============================================================================

const SINGLE_SERIES_FAMILIES = new Set<ChartFamily>(["pie", "gauge"]);

type RepresentationItem = SeriesItemConfig;
let repIdCounter = 0;
function toRepresentationItems(items: RepresentationConfig[]): RepresentationItem[] {
  return items.map((r) => ({ ...r, _id: `rep-${++repIdCounter}` }));
}

function clearRightAxisAssignments(
  series: RepresentationItem[]
): RepresentationItem[] {
  return series.map((r) => (r.yAxisIndex === 1 ? { ...r, yAxisIndex: 0 } : r));
}

// ============================================================================
// Component
// ============================================================================

export function DashletSettings({
  isOpen,
  onClose,
  config,
  onSave,
  dictionary,
  dashletName,
  widgetId,
}: Readonly<DashletSettingsProps<DashletConfig>>) {
  const activeProviders = useActiveProviders();
  const refresh = useWidgetRefreshSettings(config, dictionary);
  const { schemas } = usePlannerContext();

  // Visualization state
  const [title, setTitle] = useState(config.title ?? "Chart v2");
  const [chartFamily, setChartFamily] = useState<ChartFamily>(config.chartFamily ?? "cartesian");
  const [xAxisColumn, setXAxisColumn] = useState(config.xAxisColumn ?? "");
  const [representations, setRepresentations] = useState<RepresentationItem[]>(
    toRepresentationItems(
      config.representations?.length
        ? config.representations
        : [{ columnKey: "", label: "", type: "bar" }]
    )
  );
  const [axisAssignmentsChanged, setAxisAssignmentsChanged] = useState(false);
  // Saved charts can have dormant right-axis assignments.
  const usesRightAxis = axisAssignmentsChanged
    ? representations.some((r) => r.yAxisIndex === 1)
    : (config.dualYAxis ?? false);
  const [xAxisLabel, setXAxisLabel] = useState(config.xAxisLabel ?? "");
  const [yAxisLabel, setYAxisLabel] = useState(config.yAxisLabel ?? "");
  const [yAxisLabelRight, setYAxisLabelRight] = useState(config.yAxisLabelRight ?? "");
  const [showLegend, setShowLegend] = useState(config.showLegend ?? true);
  const [legendPosition, setLegendPosition] = useState<LegendPosition>(
    config.legendPosition ?? "bottom"
  );
  const [legendAlign, setLegendAlign] = useState<LegendAlign>(config.legendAlign ?? "center");
  const [horizontal, setHorizontal] = useState(config.horizontal ?? false);
  const [customColors, setCustomColors] = useState<string[]>(config.customColors ?? []);
  const [xAxisDateFormat, setXAxisDateFormat] = useState<XAxisDateFormat>(
    config.xAxisDateFormat ?? "none"
  );
  const colorRules = useChartColorSettings({ valueColorRules: config.valueColorRules });
  const categoryColors = useCategoryColors(config.categoryColors);
  const [tooltipTemplate, setTooltipTemplate] = useState(config.tooltipTemplate ?? "");
  const [clickActions, setClickActions] = useState<RowActionItemWithId[]>(() =>
    toRowActionItems(normalizeRowActions(config.clickActions))
  );

  // Data state
  const [dataMode, setDataMode] = useState<SimpleDataMode>(config.dataMode ?? "static");
  const [dataSourceId, setDataSourceId] = useState<string>(config.dataSourceId ?? "");
  const [plannerVariableName, setPlannerVariableName] = useState(
    config.plannerVariableName ?? ""
  );
  const [rowsJson, setRowsJson] = useState(JSON.stringify(config.rows ?? [], null, 2));
  const [rowsError, setRowsError] = useState<string | null>(null);

  const [detectedColumns, setDetectedColumns] = useState<string[]>(() => {
    const rows = config.rows;
    if (rows?.length > 0) return Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    return [];
  });

  const schemaSuggestions = useMemo(() => {
    if (dataMode === "planner" && plannerVariableName) return schemas.get(plannerVariableName);
    if (detectedColumns.length > 0) return detectedColumns;
    return undefined;
  }, [dataMode, plannerVariableName, schemas, detectedColumns]);

  const reconcileColumns = (keys: string[]) => {
    setDetectedColumns(keys);
    const keySet = new Set(keys);
    setXAxisColumn((prev) => (prev && keySet.has(prev) ? prev : (keys[0] ?? "")));
    setRepresentations((prev) => {
      const reconciled = prev.map((r) =>
        r.columnKey && !keySet.has(r.columnKey) ? { ...r, columnKey: "", label: "" } : r
      );
      if (reconciled.every((r) => !r.columnKey) && keys.length >= 2) {
        return toRepresentationItems([{ columnKey: keys[1], label: keys[1], type: "bar" }]);
      }
      return reconciled;
    });
  };

  const pg = usePgrestSettingsState({
    ...buildSimplePgrestConfig(
      { ...config, dataSourceId: dataSourceId || undefined },
      (detected) => reconcileColumns(detected.map((d) => d.key))
    ),
  });

  useEffect(() => {
    if (dataMode === "pgrest" && pg.pgrestFunctionName) {
      void pg.detectColumns();
    } else if (dataMode === "planner" && plannerVariableName) {
      const keys = schemas.get(plannerVariableName);
      if (keys?.length) reconcileColumns(keys);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRowsJsonChange = (val: string) => {
    setRowsJson(val);
    try {
      const parsed = JSON.parse(val);
      if (!Array.isArray(parsed)) {
        setRowsError(tr("dashboard.settings.mustBeJsonArray", dictionary));
        return;
      }
      const isObjectArray = parsed.every(
        (item) => item !== null && typeof item === "object" && !Array.isArray(item)
      );
      if (!isObjectArray) {
        setRowsError(tr("dashboard.settings.mustBeJsonArray", dictionary));
        return;
      }
      setRowsError(null);
      reconcileColumns(
        parsed.length > 0
          ? Array.from(new Set(parsed.flatMap((r: Record<string, unknown>) => Object.keys(r))))
          : []
      );
    } catch {
      setRowsError(tr("dashboard.settings.invalidJson", dictionary));
    }
  };

  const columnOptions = useMemo(
    () => detectedColumns.map((k) => ({ value: k, label: k })),
    [detectedColumns]
  );

  // ── Family change ──────────────────────────────────────────────────────────

  const handleChartFamilyChange = (family: ChartFamily) => {
    setChartFamily(family);

    if (SINGLE_SERIES_FAMILIES.has(family)) {
      setRepresentations((prev) => prev.slice(0, 1));
      setCustomColors((prev) => prev.slice(0, 1));
    }
  };

  // ── Representation CRUD ────────────────────────────────────────────────────

  const updateRepresentation = (
    id: string,
    patch: Partial<RepresentationConfig>
  ) => {
    const changesAxis = patch.yAxisIndex !== undefined;
    if (changesAxis) setAxisAssignmentsChanged(true);
    setRepresentations((prev) => {
      const series =
        changesAxis && !usesRightAxis ? clearRightAxisAssignments(prev) : prev;
      return series.map((r) => (r._id === id ? { ...r, ...patch } : r));
    });
  };

  const addRepresentation = () => {
    const defaultType: RepresentationType = "bar";
    setRepresentations((prev) => [
      ...prev,
      ...toRepresentationItems([{ columnKey: "", label: "", type: defaultType }]),
    ]);
  };

  const removeRepresentation = (id: string) => {
    const index = representations.findIndex((r) => r._id === id);
    if (usesRightAxis && representations[index]?.yAxisIndex === 1) {
      setAxisAssignmentsChanged(true);
    }
    if (index >= 0) setCustomColors((prev) => prev.filter((_, i) => i !== index));
    setRepresentations((prev) => prev.filter((r) => r._id !== id));
  };

  const updateCustomColor = (index: number, color: string) =>
    setCustomColors((prev) => {
      const next = [...prev];
      next[index] = color;
      return next;
    });

  // ── Click actions (drill-down) ─────────────────────────────────────────────

  const addClickAction = () =>
    setClickActions((prev) => [
      ...prev,
      { _id: `ca-${Date.now()}`, method: "goto", name: "", link: "", target: "_self" },
    ]);
  const updateClickAction = (
    id: string,
    patch: Partial<Pick<RowActionItemWithId, "name" | "link" | "target">>
  ) => setClickActions((prev) => prev.map((a) => (a._id === id ? { ...a, ...patch } : a)));
  const removeClickAction = (id: string) =>
    setClickActions((prev) => prev.filter((a) => a._id !== id));
  const makeClickActionPrimary = (id: string) =>
    setClickActions((prev) => {
      const action = prev.find((a) => a._id === id);
      return action ? [action, ...prev.filter((a) => a._id !== id)] : prev;
    });

  // ── Dirty tracking ─────────────────────────────────────────────────────────

  const isDirty = useSettingsDirty(isOpen, {
    title,
    chartFamily,
    xAxisColumn,
    representations,
    usesRightAxis,
    xAxisLabel,
    yAxisLabel,
    yAxisLabelRight,
    showLegend,
    legendPosition,
    legendAlign,
    horizontal,
    customColors,
    xAxisDateFormat,
    tooltipTemplate,
    clickActions,
    colorRulesJson: JSON.stringify(colorRules.rules),
    categoryColors: categoryColors.items,
    dataMode,
    rowsJson,
    pgFn: pg.pgrestFunctionName,
    pgParams: pg.pgrestParams,
    pgMethod: pg.pgrestHttpMethod,
    dataSourceId,
    plannerVariableName,
    refreshValue: refresh.value,
  });

  const isCartesian = chartFamily === "cartesian";

  // ── Save ───────────────────────────────────────────────────────────────────

  const handleSave = () => {
    const isPie = chartFamily === "pie";
    if (isPie && categoryColors.duplicateNames.size > 0) return;
    let parsedRows = config.rows ?? [];
    if (dataMode === "static") {
      if (rowsError) return;
      try {
        const parsed = JSON.parse(rowsJson);
        if (!Array.isArray(parsed)) {
          setRowsError(tr("dashboard.settings.mustBeJsonArray", dictionary));
          return;
        }
        const isObjectArray = parsed.every(
          (item) => item !== null && typeof item === "object" && !Array.isArray(item)
        );
        if (!isObjectArray) {
          setRowsError(tr("dashboard.settings.mustBeJsonArray", dictionary));
          return;
        }
        parsedRows = parsed;
      } catch {
        setRowsError(tr("dashboard.settings.invalidJson", dictionary));
        return;
      }
    }

    onSave({
      title,
      chartFamily,
      xAxisColumn,
      representations: representations
        .filter((r) => r.columnKey)
        .map(({ _id: _, ...rest }) => rest),
      xAxisLabel,
      yAxisLabel,
      yAxisLabelRight: yAxisLabelRight || undefined,
      showLegend,
      legendPosition,
      legendAlign,
      horizontal,
      dualYAxis: (isCartesian && usesRightAxis) || undefined,
      colorPalette: isPie ? config.colorPalette : "custom",
      customColors,
      categoryColors: isPie ? categoryColors.saveValue : config.categoryColors,
      xAxisDateFormat: xAxisDateFormat === "none" ? undefined : xAxisDateFormat,
      tooltipTemplate: tooltipTemplate || undefined,
      clickActions: fromRowActionItems(
        clickActions.filter((a) => a.name.trim() || a.link.trim())
      ),
      ...colorRules.buildSavePayload(),
      dataMode,
      rows: parsedRows,
      pgrestFunctionName: pg.pgrestFunctionName,
      pgrestParams: fromPgrestParamItems(pg.pgrestParams),
      pgrestHttpMethod: pg.pgrestHttpMethod,
      dataSourceId: dataSourceId || undefined,
      plannerVariableName: plannerVariableName || undefined,
      ...refresh.savePayload,
    });
    onClose();
  };

  const isSingle = SINGLE_SERIES_FAMILIES.has(chartFamily);
  const xAxisColumnLabel =
    chartFamily === "pie"
      ? tr("dashboard.settings.categoryColumn", dictionary)
      : tr("dashboard.settings.xAxisColumn", dictionary);

  // ===========================================================================
  // Visualization Tab
  // ===========================================================================

  const visualizationTab = (
    <div className="-my-4">

      {/* ── General ───────────────────────────────────────────────── */}
      <ExpandableSection title={tr("dashboard.settings.sectionGeneral", dictionary)}>
        <HbTextField
          id="cv2-title"
          label={tr("common.title", dictionary)}
          value={title}
          onChange={setTitle}
          schemaSuggestions={schemaSuggestions}
        />
        <ChartFamilyField value={chartFamily} onChange={handleChartFamilyChange} dictionary={dictionary} />
      </ExpandableSection>

      {/* ── Data Mapping ──────────────────────────────────────────── */}
      <ExpandableSection title={tr("dashboard.settings.sectionDataMapping", dictionary)}>

        {/* X-axis column (not shown for gauge) */}
        {chartFamily !== "gauge" && (
          <div>
            <Label
              htmlFor="cv2-x-col"
              className="mb-1 block text-xs font-normal text-gray-500 dark:text-gray-400"
            >
              {xAxisColumnLabel}
            </Label>
            <SettingsSelect
              id="cv2-x-col"
              value={xAxisColumn}
              onChange={setXAxisColumn}
              options={[
                {
                  value: "",
                  label: detectedColumns.length === 0
                    ? tr("dashboard.dashlets.chart.noColumnsDetected", dictionary)
                    : tr("dashboard.dashlets.chart.selectPlaceholder", dictionary),
                },
                ...columnOptions,
              ]}
            />
          </div>
        )}

        {/* Representations */}
        <SeriesList
          series={
            usesRightAxis ? representations : clearRightAxisAssignments(representations)
          }
          colors={customColors}
          single={isSingle}
          isCartesian={isCartesian}
          colorable={chartFamily !== "pie"}
          columnOptions={detectedColumns}
          schemaSuggestions={schemaSuggestions}
          dictionary={dictionary}
          onAdd={addRepresentation}
          onUpdate={updateRepresentation}
          onRemove={removeRepresentation}
          onColor={updateCustomColor}
        />
      </ExpandableSection>

      {/* ── Appearance ────────────────────────────────────────────── */}
      <ExpandableSection title={tr("dashboard.settings.sectionAppearance", dictionary)}>
        {isCartesian && (
          <>
            <SettingsFieldGrid cols={2}>
              <HbTextField
                id="cv2-x-label"
                label={tr("dashboard.settings.xAxisLabel", dictionary)}
                value={xAxisLabel}
                onChange={setXAxisLabel}
                schemaSuggestions={schemaSuggestions}
              />
              <HbTextField
                id="cv2-y-label"
                label={tr("dashboard.settings.yAxisLabel", dictionary)}
                value={yAxisLabel}
                onChange={setYAxisLabel}
                schemaSuggestions={schemaSuggestions}
              />
            </SettingsFieldGrid>
            {usesRightAxis && (
              <HbTextField
                id="cv2-y-label-right"
                label={trDynamic("dashboard.dashlets.chart_v2.yAxisLabelRight", dictionary)}
                value={yAxisLabelRight}
                onChange={setYAxisLabelRight}
                schemaSuggestions={schemaSuggestions}
              />
            )}
          </>
        )}

        <LegendField
          show={showLegend}
          onShowChange={setShowLegend}
          position={legendPosition}
          onPositionChange={setLegendPosition}
          align={legendAlign}
          onAlignChange={setLegendAlign}
          canPlace={chartFamily !== "gauge"}
          dictionary={dictionary}
        />

        {isCartesian && representations.every((r) => r.type === "bar") && (
          <SettingsToggleRow
            label={tr("dashboard.settings.horizontalBars", dictionary)}
            checked={horizontal}
            onChange={setHorizontal}
          />
        )}

        {isCartesian && (
          <SettingsToggleRow
            label={tr("dashboard.settings.xAxisIsDate", dictionary)}
            checked={xAxisDateFormat !== "none"}
            onChange={(v) => setXAxisDateFormat(v ? "month" : "none")}
          />
        )}
      </ExpandableSection>

      {/* ── Colors & Rules ────────────────────────────────────────── */}
      <ExpandableSection
        title={tr("dashboard.settings.sectionColors", dictionary)}
        defaultOpen={false}
      >
        {chartFamily === "pie" && (
          <CategoryColorsEditor
            state={categoryColors}
            source={{
              dataMode,
              column: xAxisColumn,
              rowsJson,
              pgrestFunctionName: pg.pgrestFunctionName,
              pgrestHttpMethod: pg.pgrestHttpMethod,
              pgrestParams: pg.pgrestParams,
              dataSourceId,
              plannerVariableName,
            }}
            dictionary={dictionary}
          />
        )}
        <ChartColorRulesEditor
          rules={colorRules.rules}
          dictionary={dictionary}
          onAdd={colorRules.addRule}
          onRemove={colorRules.removeRule}
          onUpdate={colorRules.updateRule}
          onToggleTarget={colorRules.toggleTarget}
        />
      </ExpandableSection>

      {/* ── Click (drill-down) ────────────────────────────────────── */}
      <ExpandableSection
        title={trDynamic("dashboard.dashlets.chart_v2.sectionClick", dictionary)}
        defaultOpen={clickActions.length > 0}
      >
        <ClickActionsEditor
          items={clickActions}
          schemaSuggestions={schemaSuggestions}
          dictionary={dictionary}
          onAdd={addClickAction}
          onUpdate={updateClickAction}
          onRemove={removeClickAction}
          onMakePrimary={makeClickActionPrimary}
        />
      </ExpandableSection>

      {/* ── Tooltip ───────────────────────────────────────────────── */}
      <ExpandableSection
        title={tr("dashboard.settings.sectionTooltip", dictionary)}
        defaultOpen={false}
      >
        <HbTextareaField
          id="cv2-tooltip-template"
          value={tooltipTemplate}
          onChange={setTooltipTemplate}
          placeholder={"{{row.name}}\n{{row.value}}"}
          rows={3}
        />
      </ExpandableSection>
    </div>
  );

  // ===========================================================================
  // Data Tab
  // ===========================================================================

  const rowsLabel = tr("dashboard.settings.rowsJsonArray", dictionary);
  const dataTab = (
    <PgrestDataTab
      id="cv2-data-mode"
      dataMode={dataMode}
      onDataModeChange={setDataMode}
      pgrest={pg}
      dictionary={dictionary}
      plannerVariableName={plannerVariableName}
      onPlannerVariableNameChange={setPlannerVariableName}
      onPlannerSchemaDetected={reconcileColumns}
      dataSourceId={dataSourceId}
      onDataSourceIdChange={setDataSourceId}
      activeProviders={activeProviders}
      staticEditor={{
        title: rowsLabel,
        content: (
          <RowsJsonEditor
            value={rowsJson}
            onChange={handleRowsJsonChange}
            error={rowsError}
            label={rowsLabel}
          />
        ),
      }}
    />
  );

  return (
    <SettingsShell
      isOpen={isOpen}
      onClose={onClose}
      onSave={handleSave}
      dictionary={dictionary}
      tabs={buildStandardTabs(dictionary, visualizationTab, dataTab)}
      className="w-md"
      footer={refresh.selectNode}
      title={dashletName}
      widgetId={widgetId}
      isDirty={isDirty}
    />
  );
}
