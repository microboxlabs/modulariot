"use client";

import { useState } from "react";
import { TextInput } from "flowbite-react";
import {
  InlineRow,
  SETTINGS_SWATCH_CLASS,
  SettingsList,
} from "../common/settings-layout";
import type { DashletSettingsProps } from "../types";
import type { DashletConfig } from "./dashlet";
import { SimpleDashletSettings } from "../common/simple-dashlet-settings";
import { hbValidationProps } from "../common/handlebars-helpers";
import { DeleteItemButton } from "../common/delete-item-button";
import { AdvancedColorPicker } from "@/features/common/components/advanced-color-picker";
import { tr } from "@/features/i18n/tr.service";
import {
  useValueColorSettings,
  ValueColorRulesEditor,
} from "./value-color-rules";

interface DetailWithId {
  id: string;
  label: string;
  value: string;
}

const FIELDS = [
  {
    id: "se-title",
    labelKey: "common.title",
    state: "title",
    hbPlaceholder: "{{row.label}}",
    staticPlaceholder: "Conversion Rate",
  },
  {
    id: "se-value",
    labelKey: "common.value",
    state: "value",
    hbPlaceholder: "{{row.rate}}",
    staticPlaceholder: "3.24",
  },
  {
    id: "se-unit",
    labelKey: "common.unit",
    state: "unit",
    hbPlaceholder: "{{row.unit}}",
    staticPlaceholder: "%",
  },
] as const;

export function DashletSettings(
  props: Readonly<DashletSettingsProps<DashletConfig>>
) {
  const { config, dictionary } = props;

  const initializeDetails = (): DetailWithId[] => {
    const defaultDetails = [
      { label: "Visitors", value: "12,847" },
      { label: "Conversions", value: "416" },
    ];
    return (config.details || defaultDetails).map((d) => ({
      ...d,
      id: crypto.randomUUID(),
    }));
  };

  const [details, setDetails] = useState(initializeDetails);
  const [valueColor, setValueColor] = useState(config.valueColor ?? "");

  const colorRules = useValueColorSettings({
    valueColorRules: config.valueColorRules,
  });


  const addDetail = () =>
    setDetails([...details, { id: crypto.randomUUID(), label: "", value: "" }]);

  const removeDetail = (id: string) =>
    setDetails(details.filter((d) => d.id !== id));

  const updateDetail = (id: string, field: "label" | "value", val: string) => {
    setDetails(details.map((d) => (d.id === id ? { ...d, [field]: val } : d)));
  };

  return (
    <SimpleDashletSettings
      fields={FIELDS}
      idPrefix="se"
      settingsProps={props}
      extraSaveFields={{
        details: details.map(({ label, value }) => ({ label, value })),
        valueColor,
        ...colorRules.buildSavePayload(),
      }}
      extraVisualization={
        <>
          <InlineRow label={tr("dashboard.settings.valueColor", dictionary)}>
            <AdvancedColorPicker
              value={valueColor}
              onChange={setValueColor}
              className={SETTINGS_SWATCH_CLASS}
              title={tr("dashboard.settings.selectColor", dictionary)}
            />
          </InlineRow>
          <ValueColorRulesEditor
            rules={colorRules.rules}
            dictionary={dictionary}
            onAdd={colorRules.addRule}
            onRemove={colorRules.removeRule}
            onUpdate={colorRules.updateRule}
            onToggleTarget={colorRules.toggleTarget}
          />
          <SettingsList
            title={tr("dashboard.settings.expandableDetails", dictionary)}
            count={details.length}
            addLabel={tr("dashboard.settings.addDetail", dictionary)}
            onAdd={addDetail}
          >
            {details.map((d) => (
              <li key={d.id} className="flex items-center gap-2 p-2">
                <TextInput
                  value={d.label}
                  onChange={(e) => updateDetail(d.id, "label", e.target.value)}
                  placeholder="{{row.label}}"
                  aria-label={tr("dashboard.settings.label", dictionary)}
                  sizing="sm"
                  className="min-w-0 flex-1"
                  {...hbValidationProps(d.label)}
                />
                <TextInput
                  value={d.value}
                  onChange={(e) => updateDetail(d.id, "value", e.target.value)}
                  placeholder="{{row.value}}"
                  aria-label={tr("common.value", dictionary)}
                  sizing="sm"
                  className="min-w-0 flex-1"
                  {...hbValidationProps(d.value)}
                />
                <DeleteItemButton
                  onClick={() => removeDetail(d.id)}
                  ariaLabel={tr("dashboard.settings.deleteDetail", dictionary)}
                />
              </li>
            ))}
          </SettingsList>
        </>
      }
    />
  );
}
