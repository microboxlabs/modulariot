"use client";

import BaseTable from "@/features/common/components/base-table/base-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { twMerge } from "tailwind-merge";
import { CARD } from "@/features/integration-config/components/integration-row";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import InlineText from "./inline-text";
import { formatCount, monogram } from "./products-view";
import type { Product, UpdateProductRequest } from "./products.types";
import { StateBadge } from "./products-ui";

/** The ring is drawn by the card's link, so editing a field inside rings only the field. */
const CARD_WITHOUT_RING = CARD.replaceAll(/has-\[:focus-visible\]:\S+/g, "");

const MAX_NAME = 80;
const MAX_DESCRIPTION = 500;

export function productHref(lang: string, code: string): string {
  return `/${lang}/users/settings/products/${encodeURIComponent(code)}`;
}

export interface ProductItemProps {
  readonly product: Product;
  readonly onSave: (
    product: Product,
    patch: Partial<UpdateProductRequest>
  ) => Promise<unknown>;
  readonly format: (amount: number, currency: string | null) => string;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

function ProductMark({
  name,
  archived,
  size,
}: Readonly<{ name: string; archived: boolean; size: string }>) {
  return (
    <span
      aria-hidden
      className={twMerge(
        "flex shrink-0 items-center justify-center rounded-lg font-semibold tracking-tight",
        archived
          ? "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
          : "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
        size
      )}
    >
      {monogram(name)}
    </span>
  );
}

function StatusBadge({
  product,
  dict,
}: Readonly<{ product: Product; dict: I18nRecord }>) {
  return (
    <StateBadge active={product.status === "ACTIVE"}>
      {trDynamic(`statuses.${product.status}`, dict)}
    </StateBadge>
  );
}

function Revenue({
  product,
  format,
  dict,
}: Readonly<{
  product: Product;
  format: ProductItemProps["format"];
  dict: I18nRecord;
}>) {
  const recurring = product.stats.monthlyRecurring;
  if (recurring.length === 0) {
    return (
      <span className="text-gray-400 dark:text-gray-500">
        {tr("card.noRevenue", dict)}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap justify-end gap-x-3 gap-y-0.5">
      {recurring.map((amount) => (
        <span
          key={amount.currency}
          className="font-semibold tabular-nums text-gray-900 dark:text-white"
        >
          {format(amount.amount, amount.currency)}
        </span>
      ))}
    </span>
  );
}

function editorsFor(
  { product, onSave, dict, lang }: ProductItemProps,
  router: ReturnType<typeof useRouter>
) {
  const open = () => router.push(productHref(lang, product.code));
  const common = {
    errorText: tr("inline.saveError", dict),
    onActivate: open,
  };
  return {
    name: {
      ...common,
      value: product.name,
      placeholder: product.code,
      label: tr("inline.editName", dict),
      required: true,
      maxLength: MAX_NAME,
      onSave: (name: string) => onSave(product, { name }),
    },
    description: {
      ...common,
      value: product.description ?? "",
      placeholder: tr("inline.addDescription", dict),
      label: tr("inline.editDescription", dict),
      multiline: true,
      maxLength: MAX_DESCRIPTION,
      onSave: (description: string) =>
        onSave(product, { description: description || null }),
    },
  };
}

/** A product as a card: the whole card opens it, its name and description are edited in place. */
export function ProductCard(props: ProductItemProps) {
  const { product, format, dict, lang } = props;
  const editors = editorsFor(props, useRouter());
  const archived = product.status === "ARCHIVED";
  const stats = [
    { key: "plans", value: product.stats.offers },
    { key: "organizations", value: product.stats.organizations },
    { key: "activeSubscriptions", value: product.stats.activeSubscriptions },
    { key: "activeCoupons", value: product.stats.activeCoupons },
  ];

  return (
    <article className={twMerge(CARD_WITHOUT_RING, "gap-4 p-4")}>
      <Link
        href={productHref(lang, product.code)}
        aria-label={tr("card.open", dict, { name: product.name })}
        className="absolute inset-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      />
      <div className="flex items-start gap-3">
        <ProductMark
          name={product.name}
          archived={archived}
          size="h-10 w-10 text-sm"
        />
        <div className="min-w-0 flex-1">
          <InlineText
            {...editors.name}
            textClassName="truncate text-base font-semibold leading-6 text-gray-900 dark:text-white"
          />
          <p className="truncate font-mono text-xs text-gray-500 dark:text-gray-400">
            {product.code}
          </p>
        </div>
        <StatusBadge product={product} dict={dict} />
      </div>
      <InlineText
        {...editors.description}
        className="min-h-10"
        textClassName="line-clamp-2 text-sm leading-5 text-gray-600 dark:text-gray-300"
      />
      <div className="@container">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-gray-100 @md:grid-cols-4 dark:bg-gray-700">
          {stats.map((stat) => (
            <div
              key={stat.key}
              className="flex flex-col-reverse gap-0.5 bg-gray-50 px-3 py-2 dark:bg-gray-900/60"
            >
              <dt className="truncate text-[11px] leading-4 text-gray-500 dark:text-gray-400">
                {trDynamic(`card.${stat.key}`, dict)}
              </dt>
              <dd className="text-lg font-semibold tabular-nums leading-6 text-gray-900 dark:text-white">
                {formatCount(stat.value, lang)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-gray-100 pt-3 text-sm dark:border-gray-700/60">
        <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
          {tr("card.monthlyRecurring", dict)}
        </span>
        <Revenue product={product} format={format} dict={dict} />
      </div>
    </article>
  );
}

export function ProductsTable({
  products,
  rootDict,
  ...props
}: Omit<ProductItemProps, "product"> & {
  readonly products: readonly Product[];
  readonly rootDict: I18nRecord;
}) {
  const { dict, lang, format } = props;
  const router = useRouter();
  const editors = (product: Product) =>
    editorsFor({ ...props, product }, router);
  return (
    <BaseTable
      dense
      rows={products}
      dictionary={rootDict}
      label={tr("title", dict)}
      rowKey={(product) => product.code}
      rowLink={(product) => ({
        href: productHref(lang, product.code),
        target: "_self",
        label: tr("card.open", dict, { name: product.name }),
      })}
      columns={[
        {
          key: "name",
          label: tr("columns.name", dict),
          value: (product) => product.name,
          render: (product) => (
            <div className="flex max-w-72 items-center gap-3">
              <ProductMark
                name={product.name}
                archived={product.status === "ARCHIVED"}
                size="h-8 w-8 text-xs"
              />
              <div className="min-w-0 flex-1">
                <InlineText
                  {...editors(product).name}
                  textClassName="truncate text-sm font-medium leading-5 text-gray-900 dark:text-white"
                />
                <p className="truncate font-mono text-xs text-gray-500 dark:text-gray-400">
                  {product.code}
                </p>
              </div>
            </div>
          ),
        },
        {
          key: "description",
          label: tr("columns.description", dict),
          value: (product) => product.description,
          render: (product) => (
            <div className="min-w-56 max-w-md">
              <InlineText
                {...editors(product).description}
                textClassName="line-clamp-2 text-xs leading-5 text-gray-600 dark:text-gray-300"
              />
            </div>
          ),
        },
        {
          key: "plans",
          label: tr("columns.plans", dict),
          value: (product) => product.stats.offers,
          render: (product) => formatCount(product.stats.offers, lang),
        },
        {
          key: "organizations",
          label: tr("columns.organizations", dict),
          value: (product) => product.stats.organizations,
          render: (product) => formatCount(product.stats.organizations, lang),
        },
        {
          key: "subscriptions",
          label: tr("columns.subscriptions", dict),
          value: (product) => product.stats.activeSubscriptions,
          render: (product) =>
            formatCount(product.stats.activeSubscriptions, lang),
        },
        {
          key: "revenue",
          label: tr("columns.revenue", dict),
          sortable: false,
          value: () => null,
          render: (product) => (
            <Revenue product={product} format={format} dict={dict} />
          ),
        },
        {
          key: "status",
          label: tr("columns.status", dict),
          value: (product) => trDynamic(`statuses.${product.status}`, dict),
          render: (product) => <StatusBadge product={product} dict={dict} />,
        },
      ]}
    />
  );
}
