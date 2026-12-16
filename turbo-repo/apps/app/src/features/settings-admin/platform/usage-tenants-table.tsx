"use client";

import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { Badge, Button } from "flowbite-react";
import { HiOutlineCurrencyDollar, HiPencil } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import { KpiStat } from "@/features/common/components/kpi-stat";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import QuotaBar from "@/features/metered-usage/quota-bar";
import { formatUsd } from "@/features/metered-usage/usage-view";
import type { UsageTenantRow } from "./usage-tenants-view";

/** A platform usage total, with the same presentation in every metered service. */
export function UsageTenantKpi({
  icon,
  title,
  value,
  description,
}: Readonly<{
  icon: IconType;
  title: string;
  value: string;
  description?: string;
}>) {
  return (
    <KpiStat
      icon={{ icon }}
      title={{ text: title, className: "text-xs" }}
      value={{ text: value, className: "text-2xl" }}
      description={description ? { text: description } : undefined}
      variant="horizontal"
    />
  );
}

/**
 * A platform usage screen's body: the KPI tiles, then every organization in
 * the app's table, each header filtering it, with its loading, error and
 * empty states. The table has the organization and its quota first, the
 * consumer's own `columns` after, and the edit button last. Texts come from
 * `dict`: `columns.*`, `loadError`, `empty`, `noMatches`, `fromPlan`,
 * `noSubscription`, `edit`. `quotaWithoutSubscription` shows the bar for an
 * organization on the plan's quota (telephony); otherwise it gets a "no
 * subscription" badge (geocoding).
 */
export default function UsageTenantsTable<R extends UsageTenantRow>({
  kpis,
  charge,
  columns,
  isLoading,
  failed,
  filtering,
  rows,
  alertPct,
  quotaWithoutSubscription = false,
  onEdit,
  rowKey = (row) => row.slug,
  dict,
  rootDict,
  lang,
}: Readonly<{
  kpis: ReactNode;
  charge: { total: number; providerCost: number | null };
  /** The consumer's columns, between the quota and the edit button. */
  columns: readonly BaseTableColumn<R>[];
  isLoading: boolean;
  failed: boolean;
  /** The page's own filters are set: an empty table says nothing matches. */
  filtering: boolean;
  /** Every organization that passes the page's filters, in its order. */
  rows: readonly R[];
  alertPct: number;
  quotaWithoutSubscription?: boolean;
  onEdit: (row: R) => void;
  /** What tells the rows apart; the organization's slug by default. */
  rowKey?: (row: R) => string;
  dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  rootDict: I18nRecord;
  lang: string;
}>) {
  const label = (key: string) => trDynamic(`columns.${key}`, dict);
  const all: BaseTableColumn<R>[] = [
    {
      key: "organization",
      label: label("organization"),
      filter: "search",
      // The name orders; the search also finds the slug.
      value: (row) => `${row.displayName} ${row.slug}`,
      render: (row) => (
        <div className="max-w-72">
          <div className="truncate text-sm font-medium text-gray-900 dark:text-white">
            {row.displayName}
          </div>
          <div className="truncate font-mono text-gray-400">{row.slug}</div>
        </div>
      ),
    },
    {
      key: "quota",
      label: label("quota"),
      // How much of its quota it used, to order by the closest to running out.
      value: (row) => {
        if (!row.subscribed && !quotaWithoutSubscription) return null;
        if (row.quota <= 0) return row.used > 0 ? 1 : 0;
        return row.used / row.quota;
      },
      render: (row) =>
        row.subscribed || quotaWithoutSubscription ? (
          <div className="min-w-48">
            <div className="flex justify-between gap-2">
              <span>
                {row.used.toLocaleString(lang)} /{" "}
                {row.quota.toLocaleString(lang)}
              </span>
              <span className="text-gray-400">
                {row.ownQuota === null ? tr("fromPlan", dict) : ""}
              </span>
            </div>
            <QuotaBar
              used={row.used}
              quota={row.quota}
              alertPct={alertPct}
              size="sm"
              className="mt-1"
            />
          </div>
        ) : (
          <Badge color="warning" size="xs" className="w-fit">
            {tr("noSubscription", dict)}
          </Badge>
        ),
    },
    ...columns,
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (row) => (
        <div className="flex justify-end">
          <Button
            size="xs"
            color="light"
            onClick={() => onEdit(row)}
            aria-label={tr("edit", dict)}
          >
            <HiPencil className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {kpis}
        <UsageTenantKpi
          icon={HiOutlineCurrencyDollar}
          title={tr("kpi.margin", dict)}
          value={formatUsd(charge.total, lang)}
          description={tr("kpi.providerCost", dict, {
            cost: formatUsd(charge.providerCost, lang),
          })}
        />
      </div>

      {failed && (
        <p className="text-sm text-red-600 dark:text-red-400">
          {tr("loadError", dict)}
        </p>
      )}
      {/* As tall as its rows: the page's column would stretch it. */}
      {!failed && (
        <div>
          <BaseTable
            label={label("organization")}
            columns={all}
            rows={rows}
            rowKey={rowKey}
            dictionary={rootDict}
            loading={isLoading}
            emptyLabel={filtering ? tr("noMatches", dict) : tr("empty", dict)}
            striped
            dense
          />
        </div>
      )}
    </div>
  );
}
