"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useDebounce } from "use-debounce";
import { Alert, Badge } from "flowbite-react";
import { twMerge } from "tailwind-merge";
import {
  CARD,
  CARD_BUTTON,
} from "@/features/integration-config/components/integration-row";
import BaseTable from "@/features/common/components/base-table/base-table";
import { useProductDictionary } from "./product-dictionary";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import CancelSubscriptionModal from "./cancel-subscription-modal";
import PlanModal from "./plan-modal";
import {
  PAGE_SIZE,
  SEARCH_DELAY_MS,
  refusalText,
  useOffers,
  useSubscribers,
  type SubscriberFilters,
} from "./products-api";
import { formatDate, formatDateTime } from "./products-view";
import type { OrganizationRef, Subscriber } from "./products.types";
import SubscriberDrawer from "./subscriber-drawer";
import { useAmountFormat } from "./amount-format";
import {
  CARD_GRID,
  EmptyCard,
  Facts,
  Loading,
  Pager,
  PlanLabel,
} from "./products-ui";

interface SubscribersTabProps {
  readonly product: string;
  readonly filters: SubscriberFilters;
  readonly layout: CatalogLayout;
  /** The page's "assign plan" button was pressed. */
  readonly assigning: boolean;
  readonly onAssigningDone: () => void;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

const PLAN_COLORS: Readonly<Record<string, string>> = {
  ACTIVE: "success",
  TRIAL: "info",
  PAST_DUE: "warning",
  CANCELED: "gray",
  NONE: "gray",
};

/** Organizations with a plan, subscription or trial of the product. */
export default function SubscribersTab(props: SubscribersTabProps) {
  const { status, offer, source } = props.filters;
  const [text] = useDebounce(props.filters.text, SEARCH_DELAY_MS);
  const filters = useMemo(
    () => ({ status, offer, source, text }),
    [status, offer, source, text]
  );
  return (
    <SubscribersPages
      key={JSON.stringify(filters)}
      {...props}
      filters={filters}
    />
  );
}

function SubscribersPages({
  product,
  filters,
  layout,
  assigning,
  onAssigningDone,
  dict,
  lang,
}: SubscribersTabProps) {
  const subscribersDict = (dict?.subscribers as I18nRecord) ?? {};
  const subscriberDict = (dict?.subscriber as I18nRecord) ?? {};
  const [page, setPage] = useState(0);
  const {
    page: subscribers,
    isLoading,
    error,
    reload,
  } = useSubscribers(product, filters, page);
  const { offers } = useOffers(product);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [planFor, setPlanFor] = useState<OrganizationRef | null>(null);
  const [canceling, setCanceling] = useState<Subscriber | null>(null);
  const items = subscribers?.items ?? [];
  const open =
    items.find((item) => item.organization.slug === openSlug) ?? null;
  const filtered = Object.values(filters).some((value) => value.trim() !== "");

  return (
    <>
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", subscribersDict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyCard>
          {filtered
            ? tr("noMatches", subscribersDict)
            : tr("empty", subscribersDict)}
        </EmptyCard>
      )}
      {items.length > 0 && (
        <SubscribersList
          subscribers={items}
          layout={layout}
          onOpen={(subscriber) => setOpenSlug(subscriber.organization.slug)}
          dict={subscribersDict}
          lang={lang}
        />
      )}
      {subscribers && (
        <Pager
          page={page}
          size={PAGE_SIZE}
          total={subscribers.total}
          onPage={setPage}
          dict={subscribersDict}
        />
      )}

      <SubscriberDrawer
        product={product}
        subscriber={open}
        onClose={() => setOpenSlug(null)}
        onSetPlan={(subscriber) => setPlanFor(subscriber.organization)}
        onCancel={setCanceling}
        dict={dict}
        lang={lang}
      />
      <PlanModal
        show={assigning || planFor !== null}
        product={product}
        organization={planFor}
        offers={offers}
        onClose={() => {
          setPlanFor(null);
          onAssigningDone();
        }}
        onSaved={() => void reload()}
        dict={subscriberDict}
        subscribersDict={subscribersDict}
      />
      <CancelSubscriptionModal
        product={product}
        subscriber={canceling}
        onClose={() => setCanceling(null)}
        onCanceled={() => void reload()}
        dict={subscriberDict}
        lang={lang}
      />
    </>
  );
}

function planOf(subscriber: Subscriber): ReactNode {
  const offer = subscriber.plan.offer;
  return offer ? <PlanLabel name={offer.name} code={offer.code} /> : "—";
}

function amountText(
  subscriber: Subscriber,
  format: (amount: number, currency: string | null) => string
): string {
  const subscription = subscriber.subscription;
  if (!subscription) return "—";
  return format(subscription.amount, subscription.currency);
}

function SubscribersList({
  subscribers,
  layout,
  onOpen,
  dict,
  lang,
}: Readonly<{
  subscribers: readonly Subscriber[];
  layout: CatalogLayout;
  onOpen: (subscriber: Subscriber) => void;
  /** `products.subscribers` subtree. */
  dict: I18nRecord;
  lang: string;
}>) {
  const rootDict = useProductDictionary();
  const { format } = useAmountFormat(lang);
  const planBadge = (subscriber: Subscriber) => (
    <Badge
      color={PLAN_COLORS[subscriber.plan.status] ?? "gray"}
      className="w-fit"
    >
      {trDynamic(`planStatuses.${subscriber.plan.status}`, dict)}
      {subscriber.plan.source &&
        subscriber.plan.source !== subscriber.plan.status &&
        ` · ${trDynamic(`sources.${subscriber.plan.source}`, dict)}`}
    </Badge>
  );
  const subscriptionText = (subscriber: Subscriber) =>
    subscriber.subscription
      ? trDynamic(
          `subscriptionStatuses.${subscriber.subscription.status}`,
          dict
        )
      : tr("noSubscription", dict);

  if (layout === "list") {
    return (
      <BaseTable
        dense
        dictionary={rootDict}
        label={tr(
          "pages.userSettings.products.sections.subscribers.label",
          rootDict
        )}
        rows={subscribers}
        rowKey={(subscriber) => subscriber.organization.slug}
        columns={[
          {
            key: "organization",
            label: tr("columns.organization", dict),
            value: (subscriber) => subscriber.organization.name,
            sortable: false,
            render: (subscriber) => (
              <>
                <button
                  type="button"
                  onClick={() => onOpen(subscriber)}
                  className="text-left font-medium text-gray-900 hover:underline dark:text-white"
                >
                  {subscriber.organization.name}
                </button>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {subscriber.organization.slug}
                </p>
              </>
            ),
          },
          {
            key: "members",
            label: tr("columns.members", dict),
            value: (subscriber) => subscriber.members,
            sortable: false,
          },
          {
            key: "plan",
            label: tr("columns.plan", dict),
            value: (subscriber) => subscriber.plan.status,
            sortable: false,
            render: (subscriber) => (
              <div className="flex flex-col gap-1">
                <span>{planOf(subscriber)}</span>
                {planBadge(subscriber)}
              </div>
            ),
          },
          {
            key: "subscription",
            label: tr("columns.subscription", dict),
            value: (subscriber) => subscriptionText(subscriber),
            sortable: false,
          },
          {
            key: "amount",
            label: tr("columns.amount", dict),
            value: (subscriber) => subscriber.subscription?.amount,
            sortable: false,
            render: (subscriber) => amountText(subscriber, format),
          },
          {
            key: "paidUntil",
            label: tr("columns.paidUntil", dict),
            value: (subscriber) => subscriber.subscription?.paidUntil,
            sortable: false,
            render: (subscriber) =>
              formatDate(subscriber.subscription?.paidUntil ?? null, lang),
          },
          {
            key: "lastCharge",
            label: tr("columns.lastCharge", dict),
            value: (subscriber) => subscriber.subscription?.lastChargeAt,
            sortable: false,
            render: (subscriber) =>
              formatDateTime(
                subscriber.subscription?.lastChargeAt ?? null,
                lang
              ),
          },
        ]}
      />
    );
  }

  return (
    <div className={CARD_GRID}>
      {subscribers.map((subscriber) => (
        <article
          key={subscriber.organization.slug}
          className={twMerge(CARD, "gap-3 p-4")}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(subscriber)}
                className={CARD_BUTTON}
              >
                {subscriber.organization.name}
              </button>
              <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                {subscriber.organization.slug} ·{" "}
                {tr("members", dict, { count: String(subscriber.members) })}
              </p>
            </div>
            {planBadge(subscriber)}
          </div>
          <Facts
            facts={[
              { label: tr("columns.plan", dict), value: planOf(subscriber) },
              {
                label: tr("columns.subscription", dict),
                value: subscriptionText(subscriber),
              },
              {
                label: tr("columns.amount", dict),
                value: amountText(subscriber, format),
              },
              {
                label: tr("columns.paidUntil", dict),
                value: formatDate(
                  subscriber.subscription?.paidUntil ?? null,
                  lang
                ),
              },
            ]}
          />
        </article>
      ))}
    </div>
  );
}
