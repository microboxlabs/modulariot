"use client";

import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { TelephonyFilters } from "./telephony-tenants-view";
import UsageTenantsToolbar from "./usage-tenants-toolbar";

/** Month, own-minutes and quota-level filters of the platform's telephony table. */
export default function TelephonyTenantsToolbar(
  props: Readonly<{
    filters: TelephonyFilters;
    onFiltersChange: (filters: TelephonyFilters) => void;
    month: string;
    onMonthChange: (month: string) => void;
    dict: I18nRecord;
    rootDict: I18nRecord;
    lang: string;
  }>
) {
  return <UsageTenantsToolbar {...props} />;
}
