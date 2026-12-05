"use client";

import { Alert } from "flowbite-react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText, useSummary } from "./products-api";
import { useAmountFormat } from "./amount-format";
import { Loading, Panel } from "./products-ui";

interface SummaryTabProps {
  readonly product: string;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

function Stat({
  label,
  value,
  help,
}: Readonly<{ label: string; value: string; help?: string }>) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">
        {value}
      </p>
      {help && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{help}</p>
      )}
    </div>
  );
}

function Breakdown({
  rows,
  none,
}: Readonly<{
  rows: readonly { key: string; label: string; value: string }[];
  none: string;
}>) {
  if (rows.length === 0) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">{none}</p>;
  }
  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-700">
      {rows.map((row) => (
        <li
          key={row.key}
          className="flex items-center justify-between py-2 text-sm"
        >
          <span className="text-gray-700 dark:text-gray-300">{row.label}</span>
          <span className="font-medium text-gray-900 dark:text-white">
            {row.value}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Totals of the product from the summary endpoint. */
export default function SummaryTab({ product, dict, lang }: SummaryTabProps) {
  const summaryDict = (dict?.summary as I18nRecord) ?? {};
  const subscribersDict = (dict?.subscribers as I18nRecord) ?? {};
  const couponsDict = (dict?.coupons as I18nRecord) ?? {};
  const { summary, isLoading, error } = useSummary(product);
  const { format } = useAmountFormat(lang);
  const numbers = new Intl.NumberFormat(lang === "en" ? "en-US" : "es-CL");

  if (isLoading) return <Loading />;
  if (error || !summary) {
    return (
      <Alert color="failure">
        {refusalText(error, tr("loadError", summaryDict))}
      </Alert>
    );
  }

  const none = tr("none", summaryDict);
  const recurring =
    summary.monthlyRecurring.length === 0
      ? "—"
      : summary.monthlyRecurring
          .map((amount) => format(amount.amount, amount.currency))
          .join(" · ");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Stat
          label={tr("organizations", summaryDict)}
          value={numbers.format(summary.organizations)}
        />
        <Stat
          label={tr("activeSubscriptions", summaryDict)}
          value={numbers.format(summary.activeSubscriptions)}
        />
        <Stat
          label={tr("monthlyRecurring", summaryDict)}
          value={recurring}
          help={tr("monthlyRecurringHelp", summaryDict)}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title={tr("byOffer", summaryDict)}>
          <Breakdown
            none={none}
            rows={Object.entries(summary.byOffer).map(([offer, count]) => ({
              key: offer,
              label: offer,
              value: numbers.format(count),
            }))}
          />
        </Panel>
        <Panel title={tr("bySource", summaryDict)}>
          <Breakdown
            none={none}
            rows={Object.entries(summary.bySource).map(([source, count]) => ({
              key: source,
              label: trDynamic(`sources.${source}`, subscribersDict),
              value: numbers.format(count),
            }))}
          />
        </Panel>
        <Panel title={tr("redemptions", summaryDict)}>
          <Breakdown
            none={none}
            rows={summary.redemptionsByCoupon.map((coupon) => ({
              key: String(coupon.couponId),
              label: `${coupon.name} · ${trDynamic(`types.${coupon.type}`, couponsDict)}`,
              value: numbers.format(coupon.redemptions),
            }))}
          />
        </Panel>
      </div>
    </div>
  );
}
