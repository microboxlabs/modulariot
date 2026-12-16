"use client";

import { useState } from "react";
import type { DashletSettingsProps } from "../types";
import type { DashletConfig } from "./dashlet";
import {
  defaultColumns,
  defaultRows,
  defaultSort,
  defaultFilter,
} from "./dashlet";
import { useSettingsState } from "../common/use-settings-state";
import { usePgrestSettingsState } from "../common/use-pgrest-settings-state";
import { PgrestSettingsSection } from "../common/pgrest-settings-section";
import { TableListSettingsShell } from "../common/table-list-settings-shell";
import { useWidgetRefreshSettings } from "../common/use-widget-refresh-settings";
import { useSettingsDirty } from "../common/use-settings-dirty";
import { fromPgrestParamItems } from "../common/pgrest-types";
import {
  buildPgrestSettingsConfig,
  buildPgrestContentLabels,
  syncColumnsFromKeys,
} from "../common/pgrest-settings-helpers";
import { PlannerVariableSelector } from "../common/planner-variable-selector";
import {
  ColumnEditor,
  RowActionsEditor,
} from "../common/settings-sections";
import { RowColorRuleSetter } from "../common/row-color-rule-setter";
import {
  ExpandableSection,
  SettingsTextField,
  SettingsToggleRow,
} from "../common/settings-fields";
import type { ColorRuleOperator } from "../common/color-rule-types";
import type { RowActionItemWithId } from "../common/action-helpers";
import {
  toRowActionItems,
  fromRowActionItems,
  normalizeRowActions,
  normalizeActionsConfig,
} from "../common/action-helpers";
import { tr } from "@/features/i18n/tr.service";
import { useDashboard } from "@/features/dashboard/context/dashboard-context";
import { useDataSources } from "@/features/data-sources/hooks/use-data-sources";
import { useDashboardFilterSuggestions } from "../common/use-filter-suggestions";
import { useSchemaSuggestions } from "../common/use-schema-suggestions";
import { SETTINGS_LABEL_CLASS, SettingsSections } from "../common/settings-layout";

/** How a selection action's link reads every selected row. */
const SELECTION_LINK_EXAMPLE = '/report?ids={{join rows "id"}}&n={{count}}';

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
  const { siteId } = useDashboard();
  const filterSuggestions = useDashboardFilterSuggestions();
  const { dataSources } = useDataSources(siteId ?? undefined);

  const activeProviders = dataSources.filter(
    (ds) => ds.isActive === true && ds.lastTestResult === true
  );

  const [dataSourceId, setDataSourceId] = useState<string>(
    config.dataSourceId ?? ""
  );
  const [plannerVariableName, setPlannerVariableName] = useState(
    config.plannerVariableName ?? ""
  );
  const [showColumnDividers, setShowColumnDividers] = useState(
    config.showColumnDividers ?? true
  );
  const [showExport, setShowExport] = useState(config.showExport ?? true);
  const [striped, setStriped] = useState(config.striped ?? false);
  const [rowActionItems, setRowActionItems] = useState<RowActionItemWithId[]>(
    () => toRowActionItems(normalizeRowActions(config.rowActions))
  );

  // Multiple selection, and the links built from all the selected rows.
  const initialSelection = normalizeActionsConfig(config.selectionActions, {
    enabled: false,
    items: [],
  });
  const [multiSelect, setMultiSelect] = useState(initialSelection.enabled);
  // As the row actions: the first is the selection's main action (a button
  // beside the title), the rest its secondary ones (⋮ and right click).
  const [selectionItems, setSelectionItems] = useState<RowActionItemWithId[]>(
    () =>
      toRowActionItems(
        initialSelection.items.map((item) => ({ ...item, method: "goto" }))
      )
  );
  function addSelectionAction() {
    setSelectionItems((prev) => [
      ...prev,
      {
        _id: `sa-new-${Date.now()}`,
        method: "goto",
        name: "",
        link: "",
        target: "_blank",
      },
    ]);
  }
  function removeSelectionAction(id: string) {
    setSelectionItems((prev) => prev.filter((a) => a._id !== id));
  }
  function updateSelectionAction(
    id: string,
    field: "name" | "link" | "target",
    value: string
  ) {
    setSelectionItems((prev) =>
      prev.map((a) => (a._id === id ? { ...a, [field]: value } : a))
    );
  }

  function addRowAction() {
    setRowActionItems((prev) => [
      ...prev,
      { _id: `ra-new-${Date.now()}`, method: "goto", name: "", link: "", target: "_self" },
    ]);
  }
  function removeRowAction(id: string) {
    setRowActionItems((prev) => prev.filter((a) => a._id !== id));
  }
  function updateRowAction(id: string, field: "name" | "link" | "target", value: string) {
    setRowActionItems((prev) =>
      prev.map((a) => (a._id === id ? { ...a, [field]: value } : a))
    );
  }

  const s = useSettingsState({
    title: config.title,
    defaultTitle: tr("dashlets.data_table_v2.name", dictionary),
    showRowCount: config.showRowCount,
    columns: config.columns,
    defaultColumns,
    rows: config.rows,
    defaultRows,
    filter: config.filter,
    defaultFilter,
    sort: config.sort,
    defaultSort,
    dataMode:
      config.dataMode === "pgrest" ? "pgrest" : (config.dataMode ?? "static"),
    apiUrl: "",
    rowColorRules: config.rowColorRules,
  });

  const pg = usePgrestSettingsState({
    pgrestFunctionName: config.pgrestFunctionName ?? "",
    pgrestParams: config.pgrestParams ?? [],
    pgrestHttpMethod: config.pgrestHttpMethod ?? "POST",
    dataSourceId: dataSourceId || undefined,
    ...buildPgrestSettingsConfig(s),
  });

  const schemaSuggestions = useSchemaSuggestions({
    dataMode: s.dataMode,
    rowsJson: s.rowsJson,
    sampleRows: pg.sampleRows,
    plannerVariableName,
  });

  const isDirty = useSettingsDirty(isOpen, {
    title: s.title,
    showRowCount: s.showRowCount,
    dataMode: s.dataMode,
    columns: s.columns,
    rowsJson: s.rowsJson,
    filterEnabled: s.filterEnabled,
    filterItems: s.filterItems,
    sortEnabled: s.sortEnabled,
    sortColumns: s.sortColumns,
    rowColorRulesEnabled: s.rowColorRulesEnabled,
    rowColorRuleItems: s.rowColorRuleItems,
    showColumnDividers,
    showExport,
    striped,
    rowActionItems,
    multiSelect,
    selectionItems,
    dataSourceId,
    plannerVariableName,
    pgFn: pg.pgrestFunctionName,
    pgParams: pg.pgrestParams,
    pgMethod: pg.pgrestHttpMethod,
    refreshValue: refresh.value,
  });

  const handleSave = () => {
    const rows = s.parseRows(
      tr("dashboard.settings.mustBeJsonArray", dictionary),
      tr("dashboard.settings.invalidJson", dictionary)
    );
    if (!rows) return;

    const { filter, sort, savedColumns, rowColorRules } =
      s.buildFilterSort();

    onSave({
      title: s.title,
      showRowCount: s.showRowCount,
      showColumnDividers,
      showExport,
      striped,
      dataMode: s.dataMode as "static" | "pgrest" | "planner",
      columns: savedColumns,
      rows,
      pgrestFunctionName: pg.pgrestFunctionName,
      pgrestParams: fromPgrestParamItems(pg.pgrestParams),
      pgrestHttpMethod: pg.pgrestHttpMethod,
      filter,
      sort,
      dataSourceId: dataSourceId || undefined,
      plannerVariableName:
        s.dataMode === "planner" ? plannerVariableName : undefined,
      rowColorRules,
      rowActions: fromRowActionItems(rowActionItems),
      selectionActions: {
        enabled: multiSelect,
        items: fromRowActionItems(selectionItems),
      },
      // Set from view mode by resizing columns — not edited here, so carry it over.
      columnWidths: config.columnWidths,
      ...refresh.savePayload,
    });
    onClose();
  };

  const pgrestContent = (
    <PgrestSettingsSection
      pgrest={pg}
      dictionary={dictionary}
      labels={buildPgrestContentLabels(dictionary)}
      dataSourceId={dataSourceId}
      onDataSourceIdChange={setDataSourceId}
      activeProviders={activeProviders}
    />
  );

  const plannerContent = (
    <PlannerVariableSelector
      label={tr("dashboard.settings.plannerVariable", dictionary)}
      value={plannerVariableName}
      onChange={setPlannerVariableName}
      onSchemaDetected={(keys) => syncColumnsFromKeys(keys, s)}
    />
  );

  const operatorLabels: Record<ColorRuleOperator, string> = {
    equals: tr("dashboard.settings.operatorEquals", dictionary),
    not_equals: tr("dashboard.settings.operatorNotEquals", dictionary),
    contains: tr("dashboard.settings.operatorContains", dictionary),
    not_contains: tr("dashboard.settings.operatorNotContains", dictionary),
    greater_than: tr("dashboard.settings.operatorGreaterThan", dictionary),
    less_than: tr("dashboard.settings.operatorLessThan", dictionary),
    greater_than_or_equal: tr("dashboard.settings.operatorGreaterThanOrEqual", dictionary),
    less_than_or_equal: tr("dashboard.settings.operatorLessThanOrEqual", dictionary),
  };
  const valuePlaceholder = tr("dashboard.settings.value", dictionary);

  // The settings panel already pads the tab (16px, from its own stylesheet):
  // no padding here, or the sections stop short of the drawer's edges.
  const visualizationTabContent = (
    <div>
      <SettingsSections>
          <ExpandableSection title={tr("dashboard.settings.sectionGeneral", dictionary)}>
            <SettingsTextField
              id="dt2-title"
              label={tr("common.title", dictionary)}
              value={s.title}
              onChange={s.setTitle}
            />
            <SettingsToggleRow
              label={tr("dashboard.settings.showRowCount", dictionary)}
              checked={s.showRowCount}
              onChange={s.setShowRowCount}
            />
            <SettingsToggleRow
              label={tr("dashboard.settings.showColumnDividers", dictionary)}
              checked={showColumnDividers}
              onChange={setShowColumnDividers}
            />
            <SettingsToggleRow
              label={tr("dashboard.settings.showExport", dictionary)}
              checked={showExport}
              onChange={setShowExport}
            />
            <SettingsToggleRow
              label={tr("dashboard.settings.striped", dictionary)}
              checked={striped}
              onChange={setStriped}
            />
          </ExpandableSection>

          <ExpandableSection title={tr("dashboard.settings.sectionUtilities", dictionary)}>
            <div className="space-y-3">
              <div>
                <RowActionsEditor
                  items={rowActionItems}
                  onAdd={addRowAction}
                  onRemove={removeRowAction}
                  onReorder={setRowActionItems}
                  onUpdate={updateRowAction}
                  labels={{
                    addAction: tr("dashboard.settings.addAction", dictionary),
                    actionName: tr("dashboard.settings.actionName", dictionary),
                    actionLink: tr("dashboard.settings.actionLink", dictionary),
                    sameTab: tr("dashboard.settings.actionTargetSelf", dictionary),
                    newTab: tr("dashboard.settings.actionTargetBlank", dictionary),
                    primarySection: tr("dashboard.settings.primarySection", dictionary),
                    secondarySection: tr("dashboard.settings.secondarySection", dictionary),
                    dragActionHere: tr("dashboard.settings.dragActionHere", dictionary),
                  }}
                />
              </div>
              <div>
                <SettingsToggleRow
                  label={tr("dashboard.settings.multiSelect", dictionary)}
                  checked={multiSelect}
                  onChange={setMultiSelect}
                />
                {multiSelect && (
                  <div className="mt-2">
                    <RowActionsEditor
                      items={selectionItems}
                      onAdd={addSelectionAction}
                      onRemove={removeSelectionAction}
                      onReorder={setSelectionItems}
                      onUpdate={updateSelectionAction}
                      labels={{
                        addAction: tr("dashboard.settings.addAction", dictionary),
                        actionName: tr("dashboard.settings.actionName", dictionary),
                        actionLink: tr("dashboard.settings.actionLink", dictionary),
                        sameTab: tr("dashboard.settings.actionTargetSelf", dictionary),
                        newTab: tr("dashboard.settings.actionTargetBlank", dictionary),
                        primarySection: tr("dashboard.settings.multiSelectPrimary", dictionary),
                        secondarySection: tr("dashboard.settings.multiSelectSecondary", dictionary),
                        dragActionHere: tr("dashboard.settings.dragActionHere", dictionary),
                      }}
                    />
                  </div>
                )}
                {multiSelect && (
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    {tr("dashboard.settings.multiSelectHint", dictionary)}{" "}
                    <code className="rounded bg-gray-100 px-1 dark:bg-gray-700">
                      {SELECTION_LINK_EXAMPLE}
                    </code>
                  </p>
                )}
              </div>
            </div>
          </ExpandableSection>

          <ExpandableSection title={tr("dashboard.settings.sectionColumns", dictionary)}>
            <div className="space-y-3">
              <ColumnEditor
                columns={s.columns}
                onAdd={s.addColumn}
                onRemove={s.removeColumn}
                onReorder={s.setColumns}
                onUpdate={s.updateColumn}
                onAddColorMapping={s.addColorMapping}
                onRemoveColorMapping={s.removeColorMapping}
                onUpdateColorMapping={s.updateColorMapping}
                handlebarsColorKeys
                schemaSuggestions={schemaSuggestions}
                filterSuggestions={filterSuggestions}
                labels={{
                  columns: tr("dashboard.settings.columns", dictionary),
                  key: tr("dashboard.settings.key", dictionary),
                  label: tr("dashboard.settings.label", dictionary),
                  addColumn: tr("dashboard.settings.addColumn", dictionary),
                  addMapping: tr("dashboard.settings.addRule", dictionary),
                  stickyColumn: tr("dashboard.settings.stickyColumn", dictionary),
                  rulesLabel: tr("dashboard.settings.colorRules", dictionary),
                  valuePlaceholder,
                  operatorLabels,
                  decoratorPlaceholder: tr("dashboard.settings.decoratorPlaceholder", dictionary),
                }}
              />
            </div>
          </ExpandableSection>

          <ExpandableSection
            title={tr("dashboard.settings.sectionColoring", dictionary)}
          >
            <p className={SETTINGS_LABEL_CLASS}>
              {tr("dashboard.settings.rowColorRulesDescription", dictionary)}
            </p>
            <RowColorRuleSetter
              title={tr("dashboard.settings.rowColorRules", dictionary)}
              enabled={s.rowColorRuleItems.length > 0}
              onToggle={s.setRowColorRulesEnabled}
              rules={s.rowColorRuleItems}
              columns={s.columnsWithKeys}
              dictionary={dictionary}
              onAdd={s.addRowColorRule}
              onRemove={s.removeRowColorRule}
              onUpdate={s.updateRowColorRule}
              hideToggle
            />
          </ExpandableSection>
      </SettingsSections>
    </div>
  );

  return (
    <TableListSettingsShell
      id="dt2"
      isOpen={isOpen}
      onClose={onClose}
      onSave={handleSave}
      state={s}
      dictionary={dictionary}
      dataTabChildren={pgrestContent}
      plannerContent={plannerContent}
      schemaSuggestions={schemaSuggestions}
      filterSuggestions={filterSuggestions}
      refreshSelect={refresh.selectNode}
      title={dashletName}
      widgetId={widgetId}
      isDirty={isDirty}
      visualizationTabContent={visualizationTabContent}
    />
  );
}
