"use client";

import { useState } from "react";
import { TextInput } from "flowbite-react";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import {
  ChoiceField,
  OptionRow,
  SETTINGS_SWATCH_CLASS,
  SETTINGS_WELL_CLASS,
} from "../common/settings-layout";
import type { DashletSettingsProps } from "../types";
import type { DashletConfig, CardVariant } from "./dashlet";
import { SimpleDashletSettings } from "../common/simple-dashlet-settings";
import { hbValidationProps } from "../common/handlebars-helpers";
import { IconPickerDropdown } from "@/features/common/components/icon-picker-dropdown";
import {
  AdvancedColorPicker,
  type PresetColor,
} from "@/features/common/components/advanced-color-picker";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  useValueColorSettings,
  ValueColorRulesEditor,
} from "./value-color-rules";

const SWATCH_CLASS = SETTINGS_SWATCH_CLASS;

/** Text-appropriate presets (darker, readable colors) */

const TEXT_PRESETS: PresetColor[] = [
  { value: "111827", label: "Near Black" },
  { value: "1f2937", label: "Dark Gray" },
  { value: "374151", label: "Gray" },
  { value: "4b5563", label: "Medium Gray" },
  { value: "1e3a8a", label: "Dark Blue" },
  { value: "166534", label: "Dark Green" },
  { value: "7c2d12", label: "Dark Orange" },
  { value: "7f1d1d", label: "Dark Red" },
];

const FIELDS = [
  {
    id: "si-title",
    labelKey: "common.title",
    state: "title",
    hbPlaceholder: "{{row.label}}",
    staticPlaceholder: "Orders",
  },
  {
    id: "si-value",
    labelKey: "common.value",
    state: "value",
    hbPlaceholder: "{{row.count}}",
    staticPlaceholder: "156",
  },
  {
    id: "si-unit",
    labelKey: "common.unit",
    state: "unit",
    hbPlaceholder: "{{row.unit}}",
    staticPlaceholder: "",
  },
  {
    id: "si-subtitle",
    labelKey: "common.subtitle",
    state: "subtitle",
    hbPlaceholder: "{{row.subtitle}}",
    staticPlaceholder: "Last 24 hours",
    multiline: true,
    rows: 3,
  },
] as const;

const VARIANT_OPTIONS: { value: CardVariant; labelKey: string }[] = [
  { value: "horizontal", labelKey: "dashboard.settings.horizontal" },
  { value: "vertical", labelKey: "dashboard.settings.vertical" },
];

export function DashletSettings(
  props: Readonly<DashletSettingsProps<DashletConfig>>
) {
  const { dictionary } = props;
  const [cardVariant, setCardVariant] = useState<CardVariant>(
    props.config.cardVariant ?? "horizontal"
  );
  const [showIcon, setShowIcon] = useState(props.config.showIcon !== false);
  const [icon, setIcon] = useState<string>(props.config.icon ?? "cart");
  const [iconColor, setIconColor] = useState<string>(
    props.config.iconColor ?? "3b82f6"
  );
  const [showBgColor, setShowBgColor] = useState(
    props.config.showBgColor === true
  );
  const [bgColor, setBgColor] = useState<string>(
    props.config.bgColor ?? "3b82f6"
  );
  const [valueColor, setValueColor] = useState<string>(
    props.config.valueColor ?? "1f2937"
  );
  const [showValueColor, setShowValueColor] = useState(
    props.config.showValueColor === true
  );
  const [secondaryColor, setSecondaryColor] = useState<string>(
    props.config.secondaryColor ?? "6b7280"
  );
  const [showSecondaryColor, setShowSecondaryColor] = useState(
    props.config.showSecondaryColor === true
  );
  const [expandable, setExpandable] = useState(
    props.config.expandable === true
  );
  const [showGoTo, setShowGoTo] = useState(props.config.showGoTo === true);
  const [goToUrl, setGoToUrl] = useState<string>(props.config.goToUrl ?? "");

  const valueColorRules = useValueColorSettings(props.config);

  return (
    <SimpleDashletSettings
      fields={FIELDS}
      idPrefix="si"
      settingsProps={props}
      extraSaveFields={{
        cardVariant,
        showIcon,
        icon,
        iconColor,
        showBgColor,
        bgColor,
        valueColor,
        showValueColor,
        secondaryColor,
        showSecondaryColor,
        expandable,
        showGoTo,
        goToUrl,
        ...valueColorRules.buildSavePayload(),
      }}
      extraVisualization={
        // One setting per row: the layout as a choice, then each optional
        // part with its switch and, at the end, what sets it.
        <>
          <ChoiceField label={tr("dashboard.settings.cardLayout", dictionary)}>
            <SegmentedControl
              kind="radio"
              size="sm"
              fill
              label={tr("dashboard.settings.cardLayout", dictionary)}
              value={cardVariant}
              onChange={setCardVariant}
              className={SETTINGS_WELL_CLASS}
              options={VARIANT_OPTIONS.map((opt) => ({
                key: opt.value,
                label: trDynamic(opt.labelKey, dictionary),
              }))}
            />
          </ChoiceField>
          <OptionRow
            label={tr("dashboard.settings.expandable", dictionary)}
            checked={expandable}
            onCheckedChange={setExpandable}
          />
          <OptionRow
            label={tr("dashboard.settings.icon", dictionary)}
            checked={showIcon}
            onCheckedChange={setShowIcon}
          >
            <IconPickerDropdown
              value={icon}
              onChange={setIcon}
              title={tr("dashboard.settings.selectIcon", dictionary)}
              searchPlaceholder={tr(
                "dashboard.settings.searchIcons",
                dictionary
              )}
              emptyMessage={tr("dashboard.settings.noIconsFound", dictionary)}
            />
            <AdvancedColorPicker
              value={iconColor}
              onChange={setIconColor}
              className={SWATCH_CLASS}
              title={tr("dashboard.settings.selectColor", dictionary)}
            />
          </OptionRow>
          <OptionRow
            label={tr("dashboard.settings.backgroundColor", dictionary)}
            checked={showBgColor}
            onCheckedChange={setShowBgColor}
          >
            <AdvancedColorPicker
              value={bgColor}
              onChange={setBgColor}
              className={SWATCH_CLASS}
              title={tr("dashboard.settings.selectColor", dictionary)}
            />
          </OptionRow>
          <OptionRow
            label={tr("dashboard.settings.valueColor", dictionary)}
            checked={showValueColor}
            onCheckedChange={setShowValueColor}
          >
            <AdvancedColorPicker
              value={valueColor}
              onChange={setValueColor}
              presets={TEXT_PRESETS}
              className={SWATCH_CLASS}
              title={tr("dashboard.settings.selectColor", dictionary)}
            />
          </OptionRow>
          <OptionRow
            label={tr("dashboard.settings.secondaryTextColor", dictionary)}
            checked={showSecondaryColor}
            onCheckedChange={setShowSecondaryColor}
          >
            <AdvancedColorPicker
              value={secondaryColor}
              onChange={setSecondaryColor}
              presets={TEXT_PRESETS}
              className={SWATCH_CLASS}
              title={tr("dashboard.settings.selectColor", dictionary)}
            />
          </OptionRow>
          <OptionRow
            label={tr("dashboard.settings.goTo", dictionary)}
            checked={showGoTo}
            onCheckedChange={setShowGoTo}
            grow
          >
            <TextInput
              id="si-go-to-url"
              type="text"
              sizing="sm"
              className="min-w-0 flex-1"
              aria-label={tr("dashboard.settings.goToUrl", dictionary)}
              value={goToUrl}
              onChange={(e) => setGoToUrl(e.target.value)}
              placeholder={tr(
                "dashboard.settings.goToUrlPlaceholder",
                dictionary
              )}
              {...hbValidationProps(goToUrl)}
            />
          </OptionRow>
          <ValueColorRulesEditor
            rules={valueColorRules.rules}
            dictionary={dictionary}
            onAdd={valueColorRules.addRule}
            onRemove={valueColorRules.removeRule}
            onUpdate={valueColorRules.updateRule}
            onToggleTarget={valueColorRules.toggleTarget}
          />
        </>
      }
    />
  );
}
