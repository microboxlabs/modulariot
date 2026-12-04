"use client";

import { useState } from "react";
import { Alert, Badge, Button } from "flowbite-react";
import { HiCheck, HiPencil, HiX } from "react-icons/hi";
import CatalogTable from "@/features/common/components/catalog-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import PricesModal from "./prices-modal";
import { refusalText, useOffers, usePrices } from "./products-api";
import { formatAmount } from "./products-view";
import type { Offer } from "./products.types";
import { EmptyCard, ErrorText, Loading, StateBadge } from "./products-ui";

interface PlansTabProps {
  readonly product: string;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

/** Each plan with its limits, features and prices; prices are edited here. */
export default function PlansTab({ product, dict, lang }: PlansTabProps) {
  const plansDict = (dict?.plans as I18nRecord) ?? {};
  const { offers, isLoading, error } = useOffers(product);

  if (isLoading) return <Loading />;
  if (error) {
    return (
      <Alert color="failure">
        {refusalText(error, tr("loadError", plansDict))}
      </Alert>
    );
  }
  if (offers.length === 0)
    return <EmptyCard>{tr("empty", plansDict)}</EmptyCard>;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {offers.map((offer) => (
        <PlanCard
          key={offer.code}
          product={product}
          offer={offer}
          dict={plansDict}
          lang={lang}
        />
      ))}
    </div>
  );
}

function limitText(value: number | null, dict: I18nRecord, lang: string) {
  if (value === null) return tr("unlimited", dict);
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "es-CL").format(value);
}

function PlanCard({
  product,
  offer,
  dict,
  lang,
}: Readonly<{
  product: string;
  offer: Offer;
  /** `products.plans` subtree. */
  dict: I18nRecord;
  lang: string;
}>) {
  const { prices, isLoading, error, save } = usePrices(product, offer.code);
  const [editing, setEditing] = useState(false);

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">
            {offer.name}
          </h3>
          <p className="font-mono text-xs text-gray-500 dark:text-gray-400">
            {offer.code}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          <Badge color={offer.visible ? "info" : "gray"}>
            {offer.visible ? tr("visible", dict) : tr("hidden", dict)}
          </Badge>
          <Badge color={offer.purchasable ? "success" : "gray"}>
            {offer.purchasable
              ? tr("purchasable", dict)
              : tr("notPurchasable", dict)}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
            {tr("limits", dict)}
          </h4>
          <dl className="flex flex-col gap-1 text-sm">
            {Object.entries(offer.limits).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-2">
                <dt className="text-gray-600 dark:text-gray-300">
                  {trDynamic(`limitNames.${key}`, dict)}
                </dt>
                <dd className="font-medium text-gray-900 dark:text-white">
                  {limitText(value, dict, lang)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
            {tr("features", dict)}
          </h4>
          <ul className="flex flex-col gap-1 text-sm">
            {Object.entries(offer.features).map(([key, enabled]) => (
              <li
                key={key}
                className={`flex items-center gap-2 ${enabled ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-500"}`}
              >
                {enabled ? (
                  <HiCheck className="h-4 w-4 text-green-600" />
                ) : (
                  <HiX className="h-4 w-4" />
                )}
                {trDynamic(`featureNames.${key}`, dict)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
            {tr("prices", dict)}
          </h4>
          <Button
            size="xs"
            color="light"
            disabled={isLoading || error !== null}
            onClick={() => setEditing(true)}
          >
            <HiPencil className="mr-1 h-3.5 w-3.5" />
            {tr("editPrices", dict)}
          </Button>
        </div>
        {isLoading && <Loading />}
        {error && (
          <ErrorText>{refusalText(error, tr("loadError", dict))}</ErrorText>
        )}
        {!isLoading && !error && prices.length === 0 && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("noPrices", dict)}
          </p>
        )}
        {prices.length > 0 && (
          <CatalogTable
            columns={[
              tr("columns.currency", dict),
              tr("columns.period", dict),
              tr("columns.amount", dict),
              tr("columns.providers", dict),
              tr("columns.active", dict),
            ]}
          >
            {prices.map((price) => (
              <tr
                key={price.id}
                className="border-t border-gray-200 dark:border-gray-700"
              >
                <td className="px-4 py-2">{price.currency}</td>
                <td className="px-4 py-2">
                  {trDynamic(`periods.${price.period}`, dict)}
                </td>
                <td className="px-4 py-2">
                  {formatAmount(price.amount, price.currency, lang)}
                </td>
                <td className="px-4 py-2">{price.providers.join(", ")}</td>
                <td className="px-4 py-2">
                  <StateBadge active={price.active}>
                    {price.active ? tr("active", dict) : tr("inactive", dict)}
                  </StateBadge>
                </td>
              </tr>
            ))}
          </CatalogTable>
        )}
      </div>

      <PricesModal
        offer={editing ? offer : null}
        prices={prices}
        onClose={() => setEditing(false)}
        onSave={save}
        dict={dict}
      />
    </section>
  );
}
