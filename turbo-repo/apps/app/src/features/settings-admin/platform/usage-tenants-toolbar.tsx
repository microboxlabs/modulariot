"use client";

import { SortBadge } from "@/features/credentials/components/sort-badge";
import { SelectFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/select-filter-badge";
import type { DashboardFilterParam } from "@/features/dashboard/types/dashboard.types";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  monthLabel,
  monthOf,
  shiftMonth,
} from "@/features/metered-usage/usage-view";
import type { UsageFilters } from "./usage-tenants-view";

const MONTHS_BACK = 12;

export function selectFilter(
  key: string,
  label: string,
  options: readonly { value: string; label: string }[]
): DashboardFilterParam {
  return { key, label, type: "select", options: [...options] };
}

/**
 * The filter strip of a platform usage table: the month and what no column
 * says, subscription and quota level. The table's headers search, filter and
 * order the rest. Labels come from `dict`: `filters.*`.
 */
export default function UsageTenantsToolbar<F extends UsageFilters>({
  filters,
  onFiltersChange,
  month,
  onMonthChange,
  dict,
  rootDict,
  lang,
}: Readonly<{
  filters: F;
  onFiltersChange: (filters: F) => void;
  month: string;
  onMonthChange: (month: string) => void;
  dict: I18nRecord;
  rootDict: I18nRecord;
  lang: string;
}>) {
  const current = monthOf(new Date());
  const months = Array.from({ length: MONTHS_BACK }, (_, i) =>
    shiftMonth(current, -i)
  );
  const subscription = selectFilter(
    "subscription",
    tr("filters.subscription", dict),
    [
      { value: "subscribed", label: tr("filters.subscribed", dict) },
      { value: "unsubscribed", label: tr("filters.unsubscribed", dict) },
    ]
  );
  const level = selectFilter("level", tr("filters.level", dict), [
    { value: "ok", label: tr("filters.levelOk", dict) },
    { value: "alert", label: tr("filters.levelAlert", dict) },
    { value: "exhausted", label: tr("filters.levelExhausted", dict) },
  ]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SortBadge
        label={tr("filters.month", dict)}
        value={month}
        defaultValue={current}
        options={months.map((m) => ({ value: m, label: monthLabel(m, lang) }))}
        onChange={onMonthChange}
      />
      <SelectFilterBadge
        filter={subscription}
        values={[...filters.subscription]}
        onApply={(values) =>
          onFiltersChange({ ...filters, subscription: values })
        }
        onClear={() => onFiltersChange({ ...filters, subscription: [] })}
        dictionary={rootDict}
      />
      <SelectFilterBadge
        filter={level}
        values={[...filters.levels]}
        onApply={(values) => onFiltersChange({ ...filters, levels: values })}
        onClear={() => onFiltersChange({ ...filters, levels: [] })}
        dictionary={rootDict}
      />
    </div>
  );
}
