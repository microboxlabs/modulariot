"use client";

import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { TenantFilters } from "./geocoding-tenants-view";
import UsageTenantsToolbar from "./usage-tenants-toolbar";

/** Month, subscription and quota-level filters of the platform's geocoding table. */
export default function GeocodingTenantsToolbar(
  props: Readonly<{
    filters: TenantFilters;
    onFiltersChange: (filters: TenantFilters) => void;
    month: string;
    onMonthChange: (month: string) => void;
    dict: I18nRecord;
    rootDict: I18nRecord;
    lang: string;
  }>
) {
  return <UsageTenantsToolbar {...props} />;
}
