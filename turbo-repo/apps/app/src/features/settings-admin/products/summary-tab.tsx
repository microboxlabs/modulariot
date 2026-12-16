"use client";

import type { ReactNode } from "react";
import { Alert, Button } from "flowbite-react";
import { HiOutlineTicket } from "react-icons/hi";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText, useOfferNames, useSummary } from "./products-api";
import { useAmountFormat } from "./amount-format";
import { Loading, Panel, PlanLabel } from "./products-ui";

interface SummaryTabProps {
  readonly product: string;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
  readonly onOpenPromotions: () => void;
}

/** A share from 0 to 1 as a whole percent; "—" when there is no total. */
function percentText(part: number, total: number, lang: string) {
  if (total <= 0) return "—";
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "es-CL", {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(part / total);
}

function Kpi({
  label,
  children,
  help,
}: Readonly<{ label: string; children: ReactNode; help?: ReactNode }>) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-white px-4 py-3 dark:bg-gray-800">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="text-2xl font-semibold leading-8 tabular-nums tracking-tight text-gray-900 dark:text-white">
        {children}
      </dd>
      {help && (
        <dd className="text-xs text-gray-500 dark:text-gray-400">{help}</dd>
      )}
    </div>
  );
}

interface Share {
  readonly key: string;
  readonly label: ReactNode;
  readonly count: number;
}

function Shares({
  rows,
  total,
  none,
  numbers,
  lang,
}: Readonly<{
  rows: readonly Share[];
  total: number;
  none: string;
  numbers: Intl.NumberFormat;
  lang: string;
}>) {
  if (rows.length === 0) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">{none}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {[...rows]
        .sort((a, b) => b.count - a.count)
        .map((row) => {
          const share = total > 0 ? Math.min(row.count / total, 1) : 0;
          return (
            <li key={row.key} className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-gray-700 dark:text-gray-300">
                  {row.label}
                </span>
                <span className="shrink-0 tabular-nums">
                  <span className="font-medium text-gray-900 dark:text-white">
                    {numbers.format(row.count)}
                  </span>
                  <span className="ml-2 inline-block w-10 text-right text-xs text-gray-500 dark:text-gray-400">
                    {percentText(row.count, total, lang)}
                  </span>
                </span>
              </div>
              <div
                aria-hidden
                className="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700"
              >
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                  style={{ width: `${share * 100}%` }}
                />
              </div>
            </li>
          );
        })}
    </ul>
  );
}

/** Totals of the product from the summary endpoint. */
export default function SummaryTab({
  product,
  dict,
  lang,
  onOpenPromotions,
}: SummaryTabProps) {
  const summaryDict = (dict?.summary as I18nRecord) ?? {};
  const subscribersDict = (dict?.subscribers as I18nRecord) ?? {};
  const couponsDict = (dict?.coupons as I18nRecord) ?? {};
  const { summary, isLoading, error } = useSummary(product);
  const offerName = useOfferNames(product);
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
  const total = summary.organizations;
  const paying = summary.payingOrganizations;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.75fr)] dark:border-gray-700 dark:bg-gray-700">
        <Kpi label={tr("organizations", summaryDict)}>
          {numbers.format(total)}
        </Kpi>
        <Kpi label={tr("activeSubscriptions", summaryDict)}>
          {numbers.format(summary.activeSubscriptions)}
        </Kpi>
        <Kpi
          label={tr("paying", summaryDict)}
          help={tr("payingHelp", summaryDict, {
            paying: numbers.format(paying),
            total: numbers.format(total),
          })}
        >
          {percentText(paying, total, lang)}
        </Kpi>
        <Kpi
          label={tr("monthlyRecurring", summaryDict)}
          help={tr("monthlyRecurringHelp", summaryDict)}
        >
          {summary.monthlyRecurring.length === 0 ? (
            "—"
          ) : (
            <span className="flex flex-wrap gap-x-4">
              {summary.monthlyRecurring.map((amount) => (
                <span key={amount.currency}>
                  {format(amount.amount, amount.currency)}
                </span>
              ))}
            </span>
          )}
        </Kpi>
      </dl>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Panel title={tr("byOffer", summaryDict)}>
          <Shares
            total={total}
            none={none}
            numbers={numbers}
            lang={lang}
            rows={Object.entries(summary.byOffer).map(([code, count]) => ({
              key: code,
              label: <PlanLabel name={offerName(code)} code={code} />,
              count,
            }))}
          />
        </Panel>
        <Panel title={tr("bySource", summaryDict)}>
          <Shares
            total={total}
            none={none}
            numbers={numbers}
            lang={lang}
            rows={Object.entries(summary.bySource).map(([source, count]) => ({
              key: source,
              label: trDynamic(`sources.${source}`, subscribersDict),
              count,
            }))}
          />
        </Panel>
        <Panel
          title={tr("redemptions", summaryDict)}
          className="lg:col-span-2 2xl:col-span-1"
        >
          {summary.redemptionsByCoupon.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300">
                <HiOutlineTicket aria-hidden className="h-5 w-5" />
              </span>
              <p className="text-sm font-medium text-gray-900 dark:text-white">
                {tr("redemptionsEmptyTitle", summaryDict)}
              </p>
              <p className="max-w-xs text-sm text-gray-500 dark:text-gray-400">
                {tr("redemptionsEmptyBody", summaryDict)}
              </p>
              <Button size="xs" color="light" onClick={onOpenPromotions}>
                {tr("openPromotions", summaryDict)}
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {[...summary.redemptionsByCoupon]
                .sort((a, b) => b.redemptions - a.redemptions)
                .map((coupon) => (
                  <li
                    key={coupon.couponId}
                    className="flex items-baseline justify-between gap-3 py-2 text-sm"
                  >
                    <span className="min-w-0">
                      <span className="text-gray-900 dark:text-white">
                        {coupon.name}
                      </span>
                      <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">
                        {trDynamic(`types.${coupon.type}`, couponsDict)}
                      </span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-gray-900 dark:text-white">
                      {numbers.format(coupon.redemptions)}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
