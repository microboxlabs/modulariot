"use client";

import { useState } from "react";
import { tr } from "@/features/i18n/tr.service";
import { OptionRow } from "../common/settings-layout";
import type { DashletSettingsProps } from "../types";
import type { DashletConfig } from "./dashlet";
import { SimpleDashletSettings } from "../common/simple-dashlet-settings";

const FIELDS = [
  { id: "ss-title", labelKey: "common.title", state: "title", hbPlaceholder: "{{row.label}}", staticPlaceholder: "Account Balance" },
  { id: "ss-value", labelKey: "common.value", state: "value", hbPlaceholder: "{{row.balance}}", staticPlaceholder: "125847.32" },
  { id: "ss-unit", labelKey: "common.unit", state: "unit", hbPlaceholder: "{{row.currency}}", staticPlaceholder: "$" },
] as const;

export function DashletSettings(
  props: Readonly<DashletSettingsProps<DashletConfig>>,
) {
  const [isSensitive, setIsSensitive] = useState(
    props.config.isSensitive ?? true,
  );

  return (
    <SimpleDashletSettings
      fields={FIELDS}
      idPrefix="ss"
      settingsProps={props}
      thresholds
      extraSaveFields={{ isSensitive }}
      extraVisualization={
        <OptionRow
          label={tr("dashboard.settings.hiddenByDefault", props.dictionary)}
          description={tr("dashboard.settings.hiddenByDefaultHint", props.dictionary)}
          checked={isSensitive}
          onCheckedChange={setIsSensitive}
        />
      }
    />
  );
}
