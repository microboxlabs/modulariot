"use client";

import { Label } from "flowbite-react";
import { REFRESH_INTERVAL_OPTIONS } from "../../types/dashboard.types";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { SettingsSelect } from "./settings-select";

interface RefreshIntervalSelectProps {
  /** Current value: number (seconds) or "inherit" (use dashboard setting) */
  value: number | "inherit" | undefined;
  onChange: (value: number | "inherit") => void;
  dictionary: I18nRecord;
}

export function RefreshIntervalSelect({
  value,
  onChange,
  dictionary,
}: Readonly<RefreshIntervalSelectProps>) {
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const current =
    value === undefined || value === "inherit" ? "inherit" : String(value);

  return (
    <div className="flex items-center gap-2 shrink-0">
      <Label
        htmlFor="refresh-interval-select"
        className="text-xs whitespace-nowrap text-gray-500 dark:text-gray-400"
      >
        {t("autoRefresh")}
      </Label>
      <SettingsSelect
        id="refresh-interval-select"
        className="min-w-56"
        value={current}
        onChange={(v) => onChange(v === "inherit" ? "inherit" : Number(v))}
        options={[
          { value: "inherit", label: t("widgetRefreshInherit") },
          ...REFRESH_INTERVAL_OPTIONS.map((opt) => ({
            value: String(opt.value),
            label: t(opt.labelKey),
          })),
        ]}
      />
    </div>
  );
}
