"use client";

import { useState } from "react";
import { ReactSortable } from "react-sortablejs";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import {
  ChoiceField,
  SETTINGS_LIST_ITEMS_CLASS,
  SETTINGS_WELL_CLASS,
  SettingsList,
  SettingsSections,
} from "../common/settings-layout";
import type { DashletSettingsProps } from "../types";
import type { DashletConfig, ChartType, ItemsSource } from "./dashlet";
import { StackedDataFields } from "./data-fields";
import { useCategoryColors } from "../common/category-colors-editor";
import {
  ExpandableSection,
  HbTextFieldList,
  HbInlineInput,
  SettingsToggleRow,
} from "../common/settings-fields";
import { PgrestDataTab } from "../common/pgrest-data-tab";
import { useSimplePgrestSettings } from "../common/use-simple-pgrest-settings";
import { useThresholdSettings } from "../common/use-threshold-settings";
import { ThresholdEditor } from "../common/threshold-editor";
import { DeleteItemButton } from "../common/delete-item-button";
import { usePlannerContext } from "../../context/planner-context";
import { useDashboardFilterSuggestions } from "../common/use-filter-suggestions";
import { useWidgetRefreshSettings } from "../common/use-widget-refresh-settings";
import { SettingsShell, buildStandardTabs } from "../common/settings-shell";
import { useSettingsDirty } from "../common/use-settings-dirty";
import { tr } from "@/features/i18n/tr.service";
import { AdvancedColorPicker } from "@/features/common/components/advanced-color-picker";

/** Default color palette for cycling through new items */
const DEFAULT_COLORS = [
  "3b82f6", // Blue
  "22c55e", // Green
  "eab308", // Yellow
  "a855f7", // Purple
  "ef4444", // Red
  "06b6d4", // Cyan
  "f97316", // Orange
  "ec4899", // Pink
];

interface StackItem {
  id: string;
  label: string;
  value: string;
  color: string;
}

const FIELDS = [
  {
    id: "st-title",
    labelKey: "common.title",
    state: "title",
    hbPlaceholder: "{{row.label}}",
    staticPlaceholder: "Traffic Sources",
  },
  {
    id: "st-unit",
    labelKey: "common.unit",
    state: "unit",
    hbPlaceholder: "{{row.unit}}",
    staticPlaceholder: "",
  },
] as const;

const FIELD_NAMES = ["title", "unit"] as const;

export function DashletSettings({
  isOpen,
  onClose,
  config,
  onSave,
  dictionary,
  dashletName,
  widgetId,
}: Readonly<DashletSettingsProps<DashletConfig>>) {
  const refresh = useWidgetRefreshSettings(config, dictionary);
  const { schemas } = usePlannerContext();
  const filterSuggestions = useDashboardFilterSuggestions();
  const [title, setTitle] = useState(config.title || "Traffic Sources");
  const [unit, setUnit] = useState(config.unit ?? "");
  const [showHeader, setShowHeader] = useState(config.showHeader ?? true);
  const [chartType, setChartType] = useState<ChartType>(
    config.chartType ?? "bar"
  );
  const [itemsSource, setItemsSource] = useState<ItemsSource>(
    config.itemsSource ?? "manual"
  );
  const [labelColumn, setLabelColumn] = useState(config.labelColumn ?? "");
  const [valueColumn, setValueColumn] = useState(config.valueColumn ?? "");
  const categoryColors = useCategoryColors(config.categoryColors);

  // Initialize items with unique IDs
  const initializeItems = (): StackItem[] => {
    const defaultItems: Omit<StackItem, "id">[] = [
      { label: "Direct", value: "45", color: "3b82f6" },
      { label: "Organic", value: "30", color: "22c55e" },
      { label: "Referral", value: "15", color: "eab308" },
      { label: "Social", value: "10", color: "a855f7" },
    ];
    return (config.items || defaultItems).map((item, i) => ({
      ...item,
      value: String(item.value),
      id: `item-${Date.now()}-${i}`,
    }));
  };

  const [items, setItems] = useState(initializeItems);
  const threshold = useThresholdSettings(config);

  const fieldValues = { title, unit };
  const fieldSetters = { title: setTitle, unit: setUnit };

  const {
    isPgrest,
    activeProviders,
    dataMode,
    dataSourceId,
    setDataSourceId,
    plannerVariableName,
    setPlannerVariableName,
    staticData,
    setStaticData,
    pg,
    handleDataModeChange,
    pgrestSaveFields,
  } = useSimplePgrestSettings({
    config,
    fieldNames: FIELD_NAMES,
    fieldValues,
    fieldSetters,
  });

  const schemaSuggestions =
    dataMode === "planner" && plannerVariableName
      ? schemas.get(plannerVariableName)
      : undefined;

  const isDirty = useSettingsDirty(isOpen, {
    title,
    items,
    unit,
    showHeader,
    chartType,
    itemsSource,
    labelColumn,
    valueColumn,
    categoryColors: categoryColors.saveValue,
    pgrestSaveFields,
    refreshValue: refresh.value,
    thresholdState: threshold.thresholdEnabled,
    thresholdField: threshold.thresholdField,
    thresholdApplyTo: threshold.thresholdApplyTo,
    thresholdRules: threshold.thresholdRules,
  });

  const handleSave = () => {
    const itemsToSave = items.map(({ label, value, color }) => ({
      label: label.trim(),
      value: value.trim(),
      color,
    }));
    onSave({
      title: title.trim() || "Traffic Sources",
      items: itemsToSave,
      unit: unit.trim(),
      showHeader,
      chartType,
      itemsSource,
      labelColumn: itemsSource === "data" ? labelColumn : undefined,
      valueColumn: itemsSource === "data" ? valueColumn : undefined,
      categoryColors:
        itemsSource === "data" ? categoryColors.saveValue : undefined,
      ...pgrestSaveFields,
      ...refresh.savePayload,
      ...threshold.buildThresholdSavePayload(),
    });
    onClose();
  };

  const addItem = () => {
    const nextColor = DEFAULT_COLORS[items.length % DEFAULT_COLORS.length];
    setItems([
      ...items,
      {
        id: `item-${Date.now()}`,
        label: "",
        value: "0",
        color: nextColor,
      },
    ]);
  };

  const removeItem = (id: string) =>
    setItems(items.filter((item) => item.id !== id));

  const updateItem = <K extends keyof StackItem>(
    id: string,
    field: K,
    val: StackItem[K]
  ) => {
    setItems(
      items.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const visualizationTab = (
    <SettingsSections>
      <ExpandableSection title={t("sectionGeneral")}>
        <SettingsToggleRow
          label={t("showHeader")}
          checked={showHeader}
          onChange={setShowHeader}
        />
        <ChoiceField label={t("chartType")}>
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={t("chartType")}
            value={chartType}
            onChange={setChartType}
            className={SETTINGS_WELL_CLASS}
            options={[
              { key: "bar", label: t("bar") },
              { key: "donut", label: t("donut") },
            ]}
          />
        </ChoiceField>
        <HbTextFieldList
          fields={FIELDS}
          fieldValues={fieldValues}
          fieldSetters={fieldSetters}
          isPgrest={isPgrest}
          dictionary={dictionary}
          schemaSuggestions={schemaSuggestions}
          filterSuggestions={filterSuggestions}
        />
      </ExpandableSection>

      <ExpandableSection title={t("categories")}>
        <ChoiceField
          description={
            itemsSource === "data" ? t("itemsFromDataDesc") : undefined
          }
        >
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={t("itemsSource")}
            value={itemsSource}
            onChange={setItemsSource}
            className={SETTINGS_WELL_CLASS}
            options={[
              { key: "manual", label: t("itemsManual") },
              { key: "data", label: t("itemsFromData") },
            ]}
          />
        </ChoiceField>
        {itemsSource === "data" ? (
          <StackedDataFields
            source={{
              dataMode,
              rowsJson: staticData,
              pgrestFunctionName: pg.pgrestFunctionName,
              pgrestHttpMethod: pg.pgrestHttpMethod,
              pgrestParams: pg.pgrestParams,
              dataSourceId,
              plannerVariableName,
            }}
            labelColumn={labelColumn}
            valueColumn={valueColumn}
            onLabelColumnChange={setLabelColumn}
            onValueColumnChange={setValueColumn}
            categoryColors={categoryColors}
            dictionary={dictionary}
          />
        ) : (
          <SettingsList
            title={t("categories")}
            count={items.length}
            addLabel={t("addCategory")}
            onAdd={addItem}
            unwrapped
          >
            <ReactSortable
              list={items}
              setList={setItems}
              animation={150}
              handle=".drag-handle"
              tag="ul"
              className={SETTINGS_LIST_ITEMS_CLASS}
            >
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-2 p-2">
                  <button
                    type="button"
                    className="drag-handle shrink-0 cursor-grab p-0.5 text-gray-400 hover:text-gray-600 active:cursor-grabbing dark:text-gray-500 dark:hover:text-gray-300"
                    aria-label="Drag to reorder"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 16 16"
                      fill="currentColor"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path
                        fillRule="evenodd"
                        d="M2 3.75A.75.75 0 0 1 2.75 3h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 3.75ZM2 8a.75.75 0 0 1 .75-.75h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 8Zm0 4.25a.75.75 0 0 1 .75-.75h10.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                  <HbInlineInput
                    value={item.label}
                    onChange={(v) => updateItem(item.id, "label", v)}
                    placeholder={
                      isPgrest
                        ? "{{row.label}}"
                        : tr("dashboard.settings.label", dictionary)
                    }
                    className="flex-1"
                    schemaSuggestions={schemaSuggestions}
                    filterSuggestions={filterSuggestions}
                    aria-label={tr(
                      "dashboard.settings.categoryAriaLabel",
                      dictionary,
                      {
                        name:
                          item.label ||
                          tr("dashboard.settings.new", dictionary),
                        field: tr("dashboard.settings.label", dictionary),
                      }
                    )}
                  />
                  <HbInlineInput
                    value={item.value}
                    onChange={(v) => updateItem(item.id, "value", v)}
                    placeholder={isPgrest ? "{{row.value}}" : "0"}
                    className="w-20"
                    schemaSuggestions={schemaSuggestions}
                    filterSuggestions={filterSuggestions}
                    aria-label={tr(
                      "dashboard.settings.categoryAriaLabel",
                      dictionary,
                      {
                        name:
                          item.label ||
                          tr("dashboard.settings.new", dictionary),
                        field: tr("common.value", dictionary),
                      }
                    )}
                  />
                  <AdvancedColorPicker
                    value={item.color}
                    onChange={(c) => updateItem(item.id, "color", c)}
                    className={`h-8 w-8 shrink-0 ${SETTINGS_WELL_CLASS}`}
                    title="Color"
                  />
                  <DeleteItemButton
                    onClick={() => removeItem(item.id)}
                    ariaLabel={tr("dashboard.settings.deleteItem", dictionary)}
                  />
                </li>
              ))}
            </ReactSortable>
          </SettingsList>
        )}
      </ExpandableSection>

      <ExpandableSection title={t("thresholds")}>
        <ThresholdEditor
          enabled={threshold.thresholdEnabled}
          onToggle={threshold.setThresholdEnabled}
          field={threshold.thresholdField}
          onFieldChange={threshold.setThresholdField}
          applyTo={threshold.thresholdApplyTo}
          onApplyToChange={threshold.setThresholdApplyTo}
          rules={threshold.thresholdRules}
          onAdd={threshold.addThresholdRule}
          onRemove={threshold.removeThresholdRule}
          onUpdate={threshold.updateThresholdRule}
          schemaSuggestions={schemaSuggestions}
          dictionary={dictionary}
        />
      </ExpandableSection>
    </SettingsSections>
  );

  const dataTab = (
    <PgrestDataTab
      id="st-data-mode"
      dataMode={dataMode}
      onDataModeChange={handleDataModeChange}
      pgrest={pg}
      dictionary={dictionary}
      plannerVariableName={plannerVariableName}
      onPlannerVariableNameChange={setPlannerVariableName}
      dataSourceId={dataSourceId}
      onDataSourceIdChange={setDataSourceId}
      activeProviders={activeProviders}
      // From the data, static rows are typed as JSON; by hand, the categories
      // themselves are the static data.
      {...(itemsSource === "data"
        ? { staticData, onStaticDataChange: setStaticData }
        : {})}
    />
  );

  return (
    <SettingsShell
      isOpen={isOpen}
      onClose={onClose}
      onSave={handleSave}
      dictionary={dictionary}
      tabs={buildStandardTabs(dictionary, visualizationTab, dataTab)}
      footer={refresh.selectNode}
      title={dashletName}
      widgetId={widgetId}
      isDirty={isDirty}
      rowsSource={{
        dataMode,
        rowsJson: staticData,
        pgrestFunctionName: pg.pgrestFunctionName,
        pgrestHttpMethod: pg.pgrestHttpMethod,
        pgrestParams: pg.pgrestParams,
        dataSourceId,
        plannerVariableName,
      }}
    />
  );
}
