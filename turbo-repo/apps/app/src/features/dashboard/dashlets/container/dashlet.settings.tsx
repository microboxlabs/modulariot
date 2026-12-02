"use client";

import { useState, useEffect } from "react";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import {
  ChoiceField,
  InlineRow,
  SETTINGS_SWATCH_CLASS,
  SETTINGS_WELL_CLASS,
  SettingsSections,
} from "../common/settings-layout";
import type { DashletSettingsProps } from "../types";
import {
  type DashletConfig,
  type ContainerVariant,
  defaultConfig,
} from "./dashlet";
import { AdvancedColorPicker } from "@/features/common/components/advanced-color-picker";
import {
  ExpandableSection,
  SettingsTextField,
  SettingsTextareaField,
  SettingsToggleRow,
} from "../common/settings-fields";
import { usePgrestSettingsState } from "../common/use-pgrest-settings-state";
import { PgrestDataTab } from "../common/pgrest-data-tab";
import { fromPgrestParamItems } from "../common/pgrest-types";
import { buildSimplePgrestConfig } from "../common/pgrest-settings-helpers";
import { useActiveProviders } from "../common/use-active-providers";
import { useWidgetRefreshSettings } from "../common/use-widget-refresh-settings";
import { SettingsShell, buildStandardTabs } from "../common/settings-shell";
import { useSettingsDirty } from "../common/use-settings-dirty";
import { usePlannerContext } from "../../context/planner-context";
import { tr } from "@/features/i18n/tr.service";

type ContainerDataMode = "static" | "pgrest" | "planner";

/**
 * Settings modal for Container dashlet
 * Uses SettingsModalShell with visualization + data provider tabs
 */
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

  // Visual settings state
  const [variant, setVariant] = useState<ContainerVariant>(
    config.variant ?? defaultConfig.variant
  );
  const [name, setName] = useState(config.name ?? defaultConfig.name);
  const [description, setDescription] = useState(
    config.description ?? defaultConfig.description
  );
  const [verMasUrl, setVerMasUrl] = useState(
    config.verMasUrl ?? defaultConfig.verMasUrl
  );
  const [openInSameTab, setOpenInSameTab] = useState(
    config.openInSameTab ?? false
  );
  const [label, setLabel] = useState(config.label ?? defaultConfig.label);
  const [borderColor, setBorderColor] = useState<string>(
    config.borderColor ?? defaultConfig.borderColor ?? "6b7280"
  );

  // Data settings state
  const [dataMode, setDataMode] = useState<ContainerDataMode>(
    config.dataMode || "static"
  );
  const [plannerVariableName, setPlannerVariableName] = useState(
    config.plannerVariableName ?? ""
  );
  const [dataSourceId, setDataSourceId] = useState<string>(
    config.dataSourceId ?? ""
  );

  const { schemas } = usePlannerContext();
  const schemaSuggestions =
    dataMode === "planner" && plannerVariableName
      ? schemas.get(plannerVariableName)
      : undefined;

  const pg = usePgrestSettingsState({
    ...buildSimplePgrestConfig({
      ...config,
      dataSourceId: dataSourceId || undefined,
    }),
  });

  // Sync state when config changes or modal opens
  useEffect(() => {
    if (!isOpen) return;
    setVariant(config.variant ?? defaultConfig.variant);
    setName(config.name ?? defaultConfig.name);
    setDescription(config.description ?? defaultConfig.description);
    setVerMasUrl(config.verMasUrl ?? defaultConfig.verMasUrl);
    setOpenInSameTab(config.openInSameTab ?? false);
    setLabel(config.label ?? defaultConfig.label);
    setBorderColor(config.borderColor ?? defaultConfig.borderColor ?? "6b7280");
    setDataMode(config.dataMode || "static");
    setPlannerVariableName(config.plannerVariableName ?? "");
    setDataSourceId(config.dataSourceId ?? "");
  }, [config, isOpen]);

  const isDirty = useSettingsDirty(isOpen, {
    variant,
    name,
    description,
    verMasUrl,
    openInSameTab,
    label,
    borderColor,
    dataMode,
    pgFn: pg.pgrestFunctionName,
    pgParams: pg.pgrestParams,
    pgMethod: pg.pgrestHttpMethod,
    plannerVariableName,
    dataSourceId,
    refreshValue: refresh.value,
  });

  const handleSave = () => {
    const newConfig: Record<string, unknown> = {
      // Visual fields (preserve all regardless of variant)
      variant,
      name: name?.trim() || tr("dashboard.defaults.untitled", dictionary),
      description: description?.trim() || "",
      verMasUrl: verMasUrl?.trim() || "",
      openInSameTab,
      label: label?.trim() || tr("dashboard.defaults.group", dictionary),
      borderColor,
      // Data fields
      dataMode,
      pgrestFunctionName: pg.pgrestFunctionName,
      pgrestParams: fromPgrestParamItems(pg.pgrestParams),
      pgrestHttpMethod: pg.pgrestHttpMethod,
      plannerVariableName:
        dataMode === "planner" ? plannerVariableName : undefined,
      dataSourceId: dataSourceId || undefined,
      ...refresh.savePayload,
    };
    onSave(newConfig);
    onClose();
  };

  const isPgrest = dataMode !== "static";

  // Visualization tab: variant toggle + conditional visual fields
  const visualizationTab = (
    <SettingsSections>
      <ExpandableSection
        title={tr("dashboard.settings.sectionGeneral", dictionary)}
      >
        <ChoiceField label={tr("dashboard.settings.containerType", dictionary)}>
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={tr("dashboard.settings.containerType", dictionary)}
            value={variant}
            onChange={setVariant}
            className={SETTINGS_WELL_CLASS}
            options={[
              {
                key: "bento-box",
                label: tr("dashboard.settings.bentoBox", dictionary),
              },
              {
                key: "labeled-group",
                label: tr("dashboard.settings.labeledGroup", dictionary),
              },
            ]}
          />
        </ChoiceField>

        {/* Conditional Fields based on variant */}
        {variant === "bento-box" ? (
          <>
            <SettingsTextField
              id="name"
              label={tr("dashboard.settings.name", dictionary)}
              value={name ?? ""}
              onChange={setName}
              placeholder={
                isPgrest
                  ? "{{row.title}}"
                  : tr("dashboard.settings.enterName", dictionary)
              }
            />
            <SettingsTextareaField
              id="description"
              label={tr("dashboard.settings.description", dictionary)}
              value={description ?? ""}
              onChange={setDescription}
              placeholder={
                isPgrest
                  ? "{{row.description}}"
                  : tr("dashboard.settings.enterDescription", dictionary)
              }
              rows={2}
            />
            <SettingsTextField
              id="verMasUrl"
              label={tr("dashboard.settings.seeMoreUrl", dictionary)}
              value={verMasUrl ?? ""}
              onChange={setVerMasUrl}
              placeholder="https://example.com"
            />
            {verMasUrl && (
              <SettingsToggleRow
                label={tr("dashboard.settings.openInSameTab", dictionary)}
                checked={openInSameTab}
                onChange={setOpenInSameTab}
              />
            )}
          </>
        ) : (
          <>
            <SettingsTextField
              id="label"
              label={tr("dashboard.settings.label", dictionary)}
              value={label ?? ""}
              onChange={setLabel}
              placeholder={
                isPgrest
                  ? "{{row.label}}"
                  : tr("dashboard.settings.enterLabel", dictionary)
              }
            />
            <InlineRow label={tr("dashboard.settings.borderColor", dictionary)}>
              <AdvancedColorPicker
                value={borderColor}
                onChange={setBorderColor}
                className={SETTINGS_SWATCH_CLASS}
                title={tr("dashboard.settings.selectBorderColor", dictionary)}
              />
            </InlineRow>
          </>
        )}

        {/* Schema hints when using planner/pgrest */}
        {isPgrest && schemaSuggestions && schemaSuggestions.length > 0 && (
          <div className="rounded-lg border border-gray-200 p-2 dark:border-gray-700 dark:bg-gray-800/50">
            <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">
              {tr("dashboard.settings.availableColumns", dictionary)}
            </p>
            <div className="flex flex-wrap gap-1">
              {schemaSuggestions.map((key) => (
                <span
                  key={key}
                  className="inline-block rounded bg-blue-100 px-1.5 py-0.5 font-mono text-xs text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
                >
                  {key}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-gray-400 dark:text-gray-500">
              {tr("dashboard.settings.useRowColumnInFields", dictionary, {
                code: "{{row.<column>}}",
              })}
            </p>
          </div>
        )}
      </ExpandableSection>
    </SettingsSections>
  );

  // Data provider tab
  const dataTab = (
    <PgrestDataTab
      id="container-data-mode"
      dataMode={dataMode}
      onDataModeChange={(v) => setDataMode(v as ContainerDataMode)}
      pgrest={pg}
      dictionary={dictionary}
      plannerVariableName={plannerVariableName}
      onPlannerVariableNameChange={setPlannerVariableName}
      dataSourceId={dataSourceId}
      onDataSourceIdChange={(v) => {
        setDataSourceId(v);
      }}
      activeProviders={activeProviders}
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
    />
  );
}
