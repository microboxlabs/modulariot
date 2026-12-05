"use client";

import { Badge, Button, DropdownItem } from "flowbite-react";
import {
  HiCheck,
  HiOutlineArchive,
  HiOutlineCurrencyDollar,
  HiOutlineRefresh,
  HiPencil,
} from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import { RowMenu } from "@/features/integration-config/components/integration-row";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type { CurrencyDecimals } from "./products-form";
import { formatAmount, formatCount } from "./products-view";
import type {
  FeatureDefinition,
  LimitDefinition,
  Offer,
  Price,
  PricePeriod,
} from "./products.types";
import { ErrorText, Loading } from "./products-ui";
import type { ApiError } from "../data/json-client";
import { refusalText } from "./products-api";

const PERIODS: readonly PricePeriod[] = ["MONTHLY", "ANNUAL"];

/** "Mercado Pago" for MERCADOPAGO; an unknown provider keeps its code. */
export function providerLabel(provider: string, dict: I18nRecord): string {
  const label = trDynamic(`providers.${provider}`, dict);
  return label === `providers.${provider}` ? provider : label;
}

/** The active prices by currency, each with its monthly and annual price and its providers. */
export function pricesByCurrency(prices: readonly Price[]) {
  const groups = new Map<
    string,
    { prices: Partial<Record<PricePeriod, Price>>; providers: Set<string> }
  >();
  for (const price of prices) {
    if (!price.active) continue;
    const group = groups.get(price.currency) ?? {
      prices: {},
      providers: new Set<string>(),
    };
    group.prices[price.period] = price;
    for (const provider of price.providers) group.providers.add(provider);
    groups.set(price.currency, group);
  }
  return [...groups.entries()].map(([currency, group]) => ({
    currency,
    prices: group.prices,
    providers: [...group.providers],
  }));
}

export interface PlanCardProps {
  readonly offer: Offer;
  readonly limitDefinitions: readonly LimitDefinition[];
  readonly featureDefinitions: readonly FeatureDefinition[];
  readonly prices: readonly Price[];
  readonly pricesLoading: boolean;
  readonly pricesError: ApiError | null;
  readonly decimals: CurrencyDecimals;
  readonly onEdit: () => void;
  readonly onEditPrices: () => void;
  readonly onArchive: () => void;
  /** `products.plans` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

function PriceFigure({
  price,
  decimals,
  per,
  lang,
}: Readonly<{
  price: Price;
  decimals: CurrencyDecimals;
  per: string;
  lang: string;
}>) {
  return (
    <span className="flex flex-col">
      <span className="text-2xl font-semibold leading-8 tabular-nums tracking-tight text-gray-900 dark:text-white">
        {formatAmount(price.amount, null, lang, decimals.get(price.currency))}
      </span>
      <span className="text-xs text-gray-500 dark:text-gray-400">{per}</span>
    </span>
  );
}

function Prices({
  prices,
  decimals,
  dict,
  lang,
}: Readonly<{
  prices: readonly Price[];
  decimals: CurrencyDecimals;
  dict: I18nRecord;
  lang: string;
}>) {
  const groups = pricesByCurrency(prices);
  if (groups.length === 0) {
    return (
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {tr("noPrices", dict)}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {groups.map((group) => (
        <li key={group.currency} className="flex flex-col gap-1.5">
          <div className="flex items-start gap-3">
            <span className="mt-1.5 w-11 shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-center text-xs font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-200">
              {group.currency}
            </span>
            <div className="flex flex-wrap gap-x-8 gap-y-2">
              {PERIODS.flatMap((period) => {
                const price = group.prices[period];
                return price
                  ? [
                      <PriceFigure
                        key={period}
                        price={price}
                        decimals={decimals}
                        per={
                          period === "MONTHLY"
                            ? tr("perMonth", dict)
                            : tr("perYear", dict)
                        }
                        lang={lang}
                      />,
                    ]
                  : [];
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-1 pl-14">
            {group.providers.map((provider) => (
              <span
                key={provider}
                className="rounded-full border border-gray-200 px-2 py-0.5 text-[11px] text-gray-600 dark:border-gray-600 dark:text-gray-300"
              >
                {providerLabel(provider, dict)}
              </span>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function limitText(
  value: number | null | undefined,
  unit: string | null,
  dict: I18nRecord,
  lang: string
): string {
  if (value === null || value === undefined) return tr("unlimited", dict);
  const number = formatCount(value, lang);
  return unit ? `${number} ${unit}` : number;
}

function Limits({
  offer,
  definitions,
  dict,
  lang,
}: Readonly<{
  offer: Offer;
  definitions: readonly LimitDefinition[];
  dict: I18nRecord;
  lang: string;
}>) {
  if (definitions.length === 0) {
    return (
      <p className="text-xs text-gray-400 dark:text-gray-500">
        {tr("noLimits", dict)}
      </p>
    );
  }
  return (
    <dl className="flex flex-col divide-y divide-gray-100 text-sm dark:divide-gray-700/60">
      {definitions.map((definition) => {
        const value = offer.limits[definition.key];
        const unlimited = value === null || value === undefined;
        return (
          <div
            key={definition.key}
            className="flex items-baseline justify-between gap-3 py-1.5"
          >
            <dt className="min-w-0 truncate text-gray-600 dark:text-gray-300">
              {definition.name}
            </dt>
            <dd
              className={twMerge(
                "shrink-0 font-medium tabular-nums",
                unlimited
                  ? "text-blue-700 dark:text-blue-300"
                  : "text-gray-900 dark:text-white"
              )}
            >
              {limitText(value, definition.unit, dict, lang)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Features({
  offer,
  definitions,
  dict,
}: Readonly<{
  offer: Offer;
  definitions: readonly FeatureDefinition[];
  dict: I18nRecord;
}>) {
  if (definitions.length === 0) {
    return (
      <p className="text-xs text-gray-400 dark:text-gray-500">
        {tr("noFeatures", dict)}
      </p>
    );
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {definitions.map((definition) => {
        const included = offer.features[definition.key] === true;
        return (
          <li
            key={definition.key}
            className={twMerge(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs",
              included
                ? "bg-green-50 font-medium text-green-800 dark:bg-green-900/30 dark:text-green-300"
                : "bg-gray-100 text-gray-500 dark:bg-gray-700/60 dark:text-gray-400"
            )}
          >
            {included && <HiCheck aria-hidden className="h-3.5 w-3.5" />}
            <span>{definition.name}</span>
            {!included && (
              <span className="sr-only">({tr("notIncluded", dict)})</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Heading({ children }: Readonly<{ children: string }>) {
  return (
    <h4 className="mb-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
      {children}
    </h4>
  );
}

function PlanStatusBadges({
  offer,
  dict,
}: Readonly<{ offer: Offer; dict: I18nRecord }>) {
  if (offer.archived) return <Badge color="gray">{tr("archived", dict)}</Badge>;

  return (
    <>
      <Badge color={offer.visible ? "info" : "gray"}>
        {offer.visible ? tr("visible", dict) : tr("hidden", dict)}
      </Badge>
      <Badge color={offer.purchasable ? "success" : "gray"}>
        {offer.purchasable
          ? tr("purchasable", dict)
          : tr("notPurchasable", dict)}
      </Badge>
    </>
  );
}

/** A plan: its prices first, then its limits and features. */
export default function PlanCard({
  offer,
  limitDefinitions,
  featureDefinitions,
  prices,
  pricesLoading,
  pricesError,
  decimals,
  onEdit,
  onEditPrices,
  onArchive,
  dict,
  lang,
}: PlanCardProps) {
  const inactive = prices.filter((price) => !price.active).length;
  const canEditPrices = !pricesLoading && pricesError === null;
  const menuDict = { menu: { label: tr("menu", dict, { name: offer.name }) } };

  return (
    <section
      aria-label={offer.name}
      className={twMerge(
        "row-span-3 grid grid-rows-subgrid rounded-lg border bg-white p-4 dark:bg-gray-800",
        offer.archived
          ? "border-dashed border-gray-300 bg-gray-50/80 dark:border-gray-600 dark:bg-gray-800/50"
          : "border-gray-200 dark:border-gray-700"
      )}
    >
      <header className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3
              className={twMerge(
                "truncate text-base font-semibold leading-6",
                offer.archived
                  ? "text-gray-500 dark:text-gray-400"
                  : "text-gray-900 dark:text-white"
              )}
            >
              {offer.name}
            </h3>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">
              <span className="font-mono">{offer.code}</span>
              <span className="ml-2">
                {tr("order", dict, { order: String(offer.sortOrder) })}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
            <PlanStatusBadges offer={offer} dict={dict} />
            <RowMenu dict={menuDict}>
              <DropdownItem icon={HiPencil} onClick={onEdit}>
                {tr("edit", dict)}
              </DropdownItem>
              <DropdownItem
                icon={HiOutlineCurrencyDollar}
                disabled={!canEditPrices}
                onClick={onEditPrices}
              >
                {tr("editPrices", dict)}
              </DropdownItem>
              <DropdownItem
                icon={offer.archived ? HiOutlineRefresh : HiOutlineArchive}
                onClick={onArchive}
              >
                {offer.archived ? tr("unarchive", dict) : tr("archive", dict)}
              </DropdownItem>
            </RowMenu>
          </div>
        </div>
        {offer.description && (
          <p
            title={offer.description}
            className="line-clamp-2 text-sm text-gray-500 dark:text-gray-400"
          >
            {offer.description}
          </p>
        )}
      </header>

      <div className={offer.archived ? "opacity-70" : undefined}>
        {pricesLoading && <Loading />}
        {pricesError && (
          <ErrorText>
            {refusalText(pricesError, tr("loadError", dict))}
          </ErrorText>
        )}
        {!pricesLoading && !pricesError && (
          <Prices prices={prices} decimals={decimals} dict={dict} lang={lang} />
        )}
        <div className="mt-3 flex items-center gap-3">
          <Button
            size="xs"
            color="light"
            disabled={!canEditPrices}
            onClick={onEditPrices}
          >
            <HiOutlineCurrencyDollar className="mr-1 h-3.5 w-3.5" />
            {tr("editPrices", dict)}
          </Button>
          {inactive > 0 && (
            <span className="text-xs text-gray-400 dark:text-gray-500">
              {tr("inactivePrices", dict, { count: String(inactive) })}
            </span>
          )}
        </div>
      </div>

      <div
        className={twMerge(
          "flex flex-col gap-4 self-start border-t border-gray-100 pt-3 dark:border-gray-700/60",
          offer.archived && "opacity-70"
        )}
      >
        <div>
          <Heading>{tr("limits", dict)}</Heading>
          <Limits
            offer={offer}
            definitions={limitDefinitions}
            dict={dict}
            lang={lang}
          />
        </div>
        <div>
          <Heading>{tr("features", dict)}</Heading>
          <Features
            offer={offer}
            definitions={featureDefinitions}
            dict={dict}
          />
        </div>
      </div>
    </section>
  );
}
