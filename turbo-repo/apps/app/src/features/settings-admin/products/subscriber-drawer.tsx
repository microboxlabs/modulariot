"use client";

import { useState } from "react";
import { Alert, Button, Select } from "flowbite-react";
import { HiOutlineOfficeBuilding, HiPencil, HiX } from "react-icons/hi";
import BaseTable from "@/features/common/components/base-table/base-table";
import { useProductDictionary } from "./product-dictionary";
import { SettingsDrawerShell } from "@/features/common/components/settings-drawer/settings-drawer-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { useAmountFormat } from "./amount-format";
import {
  refusalText,
  useOfferNames,
  useOrganizationUsage,
} from "./products-api";
import { formatDate, formatDateTime } from "./products-view";
import type { Subscriber, UsageReport } from "./products.types";
import { EmptyCard, Facts, Loading, Panel, PlanLabel } from "./products-ui";

interface SubscriberDrawerProps {
  readonly product: string;
  readonly subscriber: Subscriber | null;
  readonly onClose: () => void;
  readonly onSetPlan: (subscriber: Subscriber) => void;
  readonly onCancel: (subscriber: Subscriber) => void;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

/** Whether the owner may still cancel this subscription at the provider. */
export function cancellable(subscriber: Subscriber): boolean {
  const status = subscriber.subscription?.status;
  return status === "ACTIVE" || status === "PAST_DUE" || status === "PENDING";
}

/** One subscriber: plan, subscription, usage, and the plan and cancel actions. */
export default function SubscriberDrawer({
  product,
  subscriber,
  onClose,
  onSetPlan,
  onCancel,
  dict,
  lang,
}: SubscriberDrawerProps) {
  const subscriberDict = (dict?.subscriber as I18nRecord) ?? {};
  return (
    <SettingsDrawerShell
      show={subscriber !== null}
      onClose={onClose}
      title={subscriber?.organization.name ?? ""}
      subtitle={subscriber?.organization.slug}
      closeLabel={tr("close", subscriberDict)}
      icon={<HiOutlineOfficeBuilding className="h-5 w-5" />}
      widthClassName="w-[52rem]"
    >
      {subscriber && (
        <SubscriberDetail
          key={subscriber.organization.slug}
          product={product}
          subscriber={subscriber}
          onSetPlan={onSetPlan}
          onCancel={onCancel}
          dict={dict}
          lang={lang}
        />
      )}
    </SettingsDrawerShell>
  );
}

function SubscriberDetail({
  product,
  subscriber,
  onSetPlan,
  onCancel,
  dict,
  lang,
}: Readonly<{
  product: string;
  subscriber: Subscriber;
  onSetPlan: (subscriber: Subscriber) => void;
  onCancel: (subscriber: Subscriber) => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const subscriberDict = (dict?.subscriber as I18nRecord) ?? {};
  const subscribersDict = (dict?.subscribers as I18nRecord) ?? {};
  const plansDict = (dict?.plans as I18nRecord) ?? {};
  const { plan, subscription } = subscriber;
  const offerName = useOfferNames(product);
  const { format } = useAmountFormat(lang);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Panel
        title={tr("plan", subscriberDict)}
        actions={
          <Button size="xs" color="light" onClick={() => onSetPlan(subscriber)}>
            <HiPencil className="mr-1 h-3.5 w-3.5" />
            {tr("planForm.title", subscriberDict)}
          </Button>
        }
      >
        <Facts
          facts={[
            {
              label: tr("facts.offer", subscriberDict),
              value: plan.offer ? (
                <PlanLabel name={plan.offer.name} code={plan.offer.code} />
              ) : (
                "—"
              ),
            },
            {
              label: tr("facts.status", subscriberDict),
              value: trDynamic(`planStatuses.${plan.status}`, subscribersDict),
            },
            {
              label: tr("facts.source", subscriberDict),
              value: plan.source
                ? trDynamic(`sources.${plan.source}`, subscribersDict)
                : "—",
            },
            {
              label: tr("facts.validUntil", subscriberDict),
              value: plan.validUntil
                ? formatDate(plan.validUntil, lang)
                : tr("noEnd", subscriberDict),
            },
            {
              label: tr("facts.members", subscriberDict),
              value: String(subscriber.members),
            },
          ]}
        />
      </Panel>

      <Panel
        title={tr("subscription", subscriberDict)}
        actions={
          cancellable(subscriber) && (
            <Button size="xs" color="red" onClick={() => onCancel(subscriber)}>
              <HiX className="mr-1 h-3.5 w-3.5" />
              {tr("cancel", subscriberDict)}
            </Button>
          )
        }
      >
        {subscription ? (
          <Facts
            columns={3}
            facts={[
              {
                label: tr("facts.status", subscriberDict),
                value: trDynamic(
                  `subscriptionStatuses.${subscription.status}`,
                  subscribersDict
                ),
              },
              {
                label: tr("facts.offer", subscriberDict),
                value: (
                  <PlanLabel
                    name={offerName(subscription.offer)}
                    code={subscription.offer}
                  />
                ),
              },
              {
                label: tr("facts.period", subscriberDict),
                value: trDynamic(`periods.${subscription.period}`, plansDict),
              },
              {
                label: tr("facts.amount", subscriberDict),
                value: format(subscription.amount, subscription.currency),
              },
              {
                label: tr("facts.listAmount", subscriberDict),
                value: format(subscription.listAmount, subscription.currency),
              },
              {
                label: tr("facts.promotionCode", subscriberDict),
                value: subscription.promotionCode ?? "—",
              },
              {
                label: tr("facts.paidUntil", subscriberDict),
                value: formatDate(subscription.paidUntil, lang),
              },
              {
                label: tr("facts.lastCharge", subscriberDict),
                value: formatDateTime(subscription.lastChargeAt, lang),
              },
              {
                label: tr("facts.createdAt", subscriberDict),
                value: formatDateTime(subscription.createdAt, lang),
              },
              ...(subscription.canceledAt
                ? [
                    {
                      label: tr("facts.canceledAt", subscriberDict),
                      value: formatDateTime(subscription.canceledAt, lang),
                    },
                    {
                      label: tr("facts.canceledBy", subscriberDict),
                      value: subscription.canceledBy ?? "—",
                    },
                    {
                      label: tr("facts.cancelReason", subscriberDict),
                      value: subscription.cancelReason ?? "—",
                    },
                  ]
                : []),
            ]}
          />
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("noSubscription", subscriberDict)}
          </p>
        )}
      </Panel>

      <UsagePanel
        product={product}
        slug={subscriber.organization.slug}
        dict={subscriberDict}
        lang={lang}
      />
    </div>
  );
}

const RANGES = ["7", "30", "90", "365"] as const;
type Range = (typeof RANGES)[number];

/** `from` and `to` (`YYYY-MM-DD`, UTC, both included) of the last `days` days. */
export function rangeOf(days: number, now: Date): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - (days - 1) * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to };
}

function byDayThenUser(a: UsageReport, b: UsageReport): number {
  return (
    b.reportDay.localeCompare(a.reportDay) || a.userId.localeCompare(b.userId)
  );
}

function UsagePanel({
  product,
  slug,
  dict,
  lang,
}: Readonly<{
  product: string;
  slug: string;
  /** `products.subscriber` subtree. */
  dict: I18nRecord;
  lang: string;
}>) {
  const rootDict = useProductDictionary();
  const [range, setRange] = useState<Range>("30");
  const [now] = useState(() => new Date());
  const period = rangeOf(Number(range), now);
  const { usage, isLoading, error } = useOrganizationUsage(
    product,
    slug,
    period.from,
    period.to
  );
  const reports = [...(usage?.reports ?? [])].sort(byDayThenUser);

  return (
    <Panel
      title={tr("usage", dict)}
      actions={
        <Select
          sizing="sm"
          aria-label={tr("range", dict)}
          value={range}
          onChange={(e) => setRange(e.target.value as Range)}
        >
          {RANGES.map((days) => (
            <option key={days} value={days}>
              {trDynamic(`ranges.${days}`, dict)}
            </option>
          ))}
        </Select>
      }
    >
      <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
        {tr("usageHelp", dict)} {formatDate(`${period.from}T00:00:00Z`, lang)} –{" "}
        {formatDate(`${period.to}T00:00:00Z`, lang)}
      </p>
      {isLoading && <Loading />}
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("usageError", dict))}
        </Alert>
      )}
      {!isLoading && !error && reports.length === 0 && (
        <EmptyCard>{tr("usageEmpty", dict)}</EmptyCard>
      )}
      {reports.length > 0 && (
        <BaseTable
          dense
          dictionary={rootDict}
          label={tr("usage", dict)}
          rows={reports}
          rowKey={(report) =>
            `${report.reportDay}/${report.userId}/${report.installation}`
          }
          columns={[
            {
              key: "day",
              label: tr("usageColumns.day", dict),
              value: (report) => report.reportDay,
              render: (report) => (
                <div className="whitespace-nowrap">
                  {formatDate(`${report.reportDay}T00:00:00Z`, lang)}
                </div>
              ),
            },
            {
              key: "user",
              label: tr("usageColumns.user", dict),
              value: (report) => report.userId,
              render: (report) => (
                <div className="max-w-40 truncate" title={report.userId}>
                  {report.userId}
                </div>
              ),
            },
            {
              key: "installation",
              label: tr("usageColumns.installation", dict),
              value: (report) => report.installation,
              render: (report) => (
                <div
                  className="max-w-32 truncate font-mono text-xs"
                  title={report.installation}
                >
                  {report.installation}
                </div>
              ),
            },
            {
              key: "app",
              label: tr("usageColumns.app", dict),
              value: (report) => report.appVersion,
              render: (report) => (
                <div className="whitespace-nowrap">
                  {[report.appVersion, report.platform]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </div>
              ),
            },
            {
              key: "counters",
              label: tr("usageColumns.counters", dict),
              value: () => null,
              sortable: false,
              render: (report) => (
                <div className="flex flex-wrap gap-1">
                  {Object.entries(report.counters ?? {}).map(([key, value]) => (
                    <span
                      key={key}
                      className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                    >
                      {key}: {value}
                    </span>
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}
    </Panel>
  );
}
