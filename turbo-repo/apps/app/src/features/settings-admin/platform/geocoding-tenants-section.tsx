"use client";

import { useMemo } from "react";
import {
  HiOutlineDatabase,
  HiOutlineOfficeBuilding,
  HiOutlineGlobeAlt,
} from "react-icons/hi";
import type { BaseTableColumn } from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { formatUsd } from "@/features/metered-usage/usage-view";
import GeocodingQuotaModal, { type QuotaTarget } from "./geocoding-quota-modal";
import {
  tenantRows,
  tenantTotals,
  visibleRows,
  type TenantFilters,
  type TenantRow,
  type TenantSort,
} from "./geocoding-tenants-view";
import { useUsageQuotaEditor } from "./usage-quota-modal";
import UsageTenantsTable, { UsageTenantKpi } from "./usage-tenants-table";
import { isFiltering, switcherOrgs } from "./usage-tenants-view";
import {
  useGeocodingPlan,
  useGeocodingSubscriptions,
} from "./use-geocoding-plan";
import { usePlatformOrganizations } from "./use-platform-organizations";

interface GeocodingTenantsSectionProps {
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
  readonly lang: string;
  /** Set in the page's filter strip, like the other catalogs. */
  readonly filters: TenantFilters;
  readonly sort: TenantSort;
  readonly month: string;
  /** The header's Assign quota button opens the modal for a new organization. */
  readonly assigning: boolean;
  readonly onAssignDone: () => void;
}

/**
 * Every organization with a geocoding subscription or usage in a month: totals,
 * a filtered table, and a modal to give or change a quota.
 */
export default function GeocodingTenantsSection({
  dict,
  rootDict,
  lang,
  filters,
  sort,
  month,
  assigning,
  onAssignDone,
}: Readonly<GeocodingTenantsSectionProps>) {
  const editor = useUsageQuotaEditor<QuotaTarget>(assigning, onAssignDone);

  const { plan } = useGeocodingPlan();
  const {
    organizations: usage,
    isLoading,
    error,
    saveSubscription,
  } = useGeocodingSubscriptions(month);
  const { organizations } = usePlatformOrganizations(true);

  const rows = useMemo(
    () => (plan ? tenantRows(usage, organizations, plan) : []),
    [usage, organizations, plan]
  );
  const totals = useMemo(() => tenantTotals(rows), [rows]);
  const alertPct = plan?.alertPct ?? 80;
  const shown = useMemo(
    () => visibleRows(rows, filters, sort, alertPct),
    [rows, filters, sort, alertPct]
  );
  const orgs = useMemo(() => switcherOrgs(organizations), [organizations]);
  const subscribed = useMemo(
    () => new Set(rows.filter((r) => r.subscribed).map((r) => r.slug)),
    [rows]
  );

  const numbers = new Intl.NumberFormat(lang);

  return (
    <>
      <UsageTenantsTable
        kpis={
          <>
            <UsageTenantKpi
              icon={HiOutlineOfficeBuilding}
              title={tr("kpi.subscribed", dict)}
              value={numbers.format(totals.subscribed)}
              description={tr("kpi.withUsage", dict, {
                count: numbers.format(rows.length),
              })}
            />
            <UsageTenantKpi
              icon={HiOutlineGlobeAlt}
              title={tr("kpi.providerCalls", dict)}
              value={numbers.format(totals.providerCalls)}
              description={tr("kpi.resolutions", dict, {
                count: numbers.format(totals.resolutions),
              })}
            />
            <UsageTenantKpi
              icon={HiOutlineDatabase}
              title={tr("kpi.cache", dict)}
              value={
                totals.cacheHitPct === null ? "—" : `${totals.cacheHitPct}%`
              }
            />
          </>
        }
        charge={{
          total: totals.chargeUsd,
          providerCost: totals.providerCostUsd,
        }}
        columns={geocodingColumns(lang, dict)}
        isLoading={isLoading}
        failed={error !== null}
        filtering={isFiltering(filters)}
        rows={shown}
        alertPct={alertPct}
        onEdit={(row) => editor.open(targetOf(row))}
        dict={dict}
        rootDict={rootDict}
        lang={lang}
      />

      <GeocodingQuotaModal
        show={editor.show}
        target={editor.editing}
        orgs={orgs}
        subscribed={subscribed}
        planQuota={plan?.resolutionsPerMonth ?? 0}
        onClose={editor.close}
        onSave={async (organization, value) => {
          await saveSubscription(organization, value);
        }}
        dict={dict}
      />
    </>
  );
}

function targetOf(row: TenantRow): QuotaTarget {
  return {
    slug: row.slug,
    name: row.displayName,
    ownQuota: row.ownQuota,
    onExhausted: row.onExhausted,
  };
}

/** Geocoding's own columns: cache, cost, charge and what happens at the quota. */
function geocodingColumns(
  lang: string,
  dict: I18nRecord
): BaseTableColumn<TenantRow>[] {
  const label = (key: string) => trDynamic(`columns.${key}`, dict);
  return [
    {
      key: "cache",
      label: label("cache"),
      value: (row) =>
        row.resolutions === 0 ? null : row.cacheHits / row.resolutions,
      render: (row) =>
        row.resolutions === 0
          ? "—"
          : `${Math.round((row.cacheHits / row.resolutions) * 100)}%`,
    },
    {
      key: "providerCost",
      label: label("providerCost"),
      value: (row) => row.providerCostUsd,
      render: (row) => formatUsd(row.providerCostUsd, lang),
    },
    {
      key: "charge",
      label: label("charge"),
      value: (row) => row.chargeUsd,
      render: (row) =>
        row.chargeUsd === null ? "—" : formatUsd(row.chargeUsd, lang),
    },
    {
      key: "onExhausted",
      label: label("onExhausted"),
      filter: "options",
      value: (row) =>
        row.subscribed
          ? trDynamic(`modes.${row.onExhausted}.label`, dict)
          : null,
    },
  ];
}
