"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Alert, Button } from "flowbite-react";
import { HiArrowLeft, HiOutlineCube, HiPencil, HiPlus } from "react-icons/hi";
import FilterSearch from "@/features/common/components/filter-search";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import { TabButtons } from "@/features/common/components/tab-buttons";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import ProductFormModal from "./product-form-modal";
import PlansTab from "./plans-tab";
import PromotionsTab from "./promotions-tab";
import SubscribersTab from "./subscribers-tab";
import SummaryTab from "./summary-tab";
import {
  NO_SUBSCRIBER_FILTERS,
  refusalText,
  useOffers,
  useProducts,
  type SubscriberFilters,
} from "./products-api";
import { NO_COUPON_FILTERS, type CouponFilters } from "./products-view";
import {
  COUPON_TYPES,
  PLAN_SOURCES,
  SUBSCRIBER_STATUSES,
  type CouponType,
} from "./products.types";
import {
  Loading,
  PlatformOwnerOnly,
  SingleFilter,
  StateBadge,
} from "./products-ui";

export const PRODUCT_TABS = [
  "summary",
  "plans",
  "promotions",
  "subscribers",
] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

export function productTabOf(params: URLSearchParams): ProductTab {
  const value = params.get("tab");
  return PRODUCT_TABS.find((tab) => tab === value) ?? "summary";
}

interface ProductDetailContentProps {
  readonly product: string;
  /** `pages.userSettings` subtree. */
  readonly dict: I18nRecord;
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/** Settings › Products › one product, in four tabs. */
export default function ProductDetailContent({
  product,
  dict,
  rootDict,
  lang,
}: ProductDetailContentProps) {
  const productsDict = (dict?.products as I18nRecord) ?? {};
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = productTabOf(params);
  const setTab = (next: ProductTab) => {
    const query = new URLSearchParams(params.toString());
    query.delete("q");
    if (next === "summary") query.delete("tab");
    else query.set("tab", next);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const { products, isLoading, error, create, update } = useProducts();
  const current = products.find((p) => p.code === product) ?? null;
  const { offers } = useOffers(product);

  const [editing, setEditing] = useState(false);
  const [couponFilters, setCouponFilters] =
    useState<CouponFilters>(NO_COUPON_FILTERS);
  const [couponLayout, setCouponLayout] = useState<CatalogLayout>("cards");
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [subscriberFilters, setSubscriberFilters] = useState<SubscriberFilters>(
    () => ({ ...NO_SUBSCRIBER_FILTERS, text: params.get("q") ?? "" })
  );
  const [subscriberLayout, setSubscriberLayout] =
    useState<CatalogLayout>("list");
  const [assigning, setAssigning] = useState(false);

  const couponsDict = (productsDict?.coupons as I18nRecord) ?? {};
  const subscribersDict = (productsDict?.subscribers as I18nRecord) ?? {};
  const layoutLabels = {
    cards: tr("viewCards", productsDict),
    list: tr("viewList", productsDict),
  };

  const filters: Partial<Record<ProductTab, ReactNode>> = {
    promotions: (
      <div className="flex flex-wrap items-center gap-2">
        <FilterSearch
          value={couponFilters.text}
          onChange={(text) => setCouponFilters({ ...couponFilters, text })}
          label={tr("search", couponsDict)}
          placeholder={tr("search", couponsDict)}
        />
        <SingleFilter
          id="coupon-state"
          label={tr("filters.state", productsDict)}
          options={(["active", "inactive"] as const).map((state) => ({
            value: state,
            label: trDynamic(`states.${state}`, couponsDict),
          }))}
          value={couponFilters.state}
          onChange={(state) =>
            setCouponFilters({
              ...couponFilters,
              state: state as CouponFilters["state"],
            })
          }
          rootDict={rootDict}
        />
        <SingleFilter
          id="coupon-type"
          label={tr("filters.type", productsDict)}
          options={COUPON_TYPES.map((type) => ({
            value: type,
            label: trDynamic(`types.${type}`, couponsDict),
          }))}
          value={couponFilters.type}
          onChange={(type) =>
            setCouponFilters({
              ...couponFilters,
              type: type as "" | CouponType,
            })
          }
          rootDict={rootDict}
        />
      </div>
    ),
    subscribers: (
      <div className="flex flex-wrap items-center gap-2">
        <FilterSearch
          value={subscriberFilters.text}
          onChange={(text) =>
            setSubscriberFilters({ ...subscriberFilters, text })
          }
          label={tr("search", subscribersDict)}
          placeholder={tr("search", subscribersDict)}
        />
        <SingleFilter
          id="subscriber-status"
          label={tr("filters.status", productsDict)}
          options={SUBSCRIBER_STATUSES.map((status) => ({
            value: status,
            label: trDynamic(`planStatuses.${status}`, subscribersDict),
          }))}
          value={subscriberFilters.status}
          onChange={(status) =>
            setSubscriberFilters({ ...subscriberFilters, status })
          }
          rootDict={rootDict}
        />
        <SingleFilter
          id="subscriber-plan"
          label={tr("filters.plan", productsDict)}
          options={offers.map((offer) => ({
            value: offer.code,
            label: offer.name,
          }))}
          value={subscriberFilters.offer}
          onChange={(offer) =>
            setSubscriberFilters({ ...subscriberFilters, offer })
          }
          rootDict={rootDict}
        />
        <SingleFilter
          id="subscriber-source"
          label={tr("filters.source", productsDict)}
          options={PLAN_SOURCES.map((source) => ({
            value: source,
            label: trDynamic(`sources.${source}`, subscribersDict),
          }))}
          value={subscriberFilters.source}
          onChange={(source) =>
            setSubscriberFilters({ ...subscriberFilters, source })
          }
          rootDict={rootDict}
        />
      </div>
    ),
  };

  const actions: Partial<Record<ProductTab, ReactNode>> = {
    promotions: (
      <>
        <LayoutToggle
          layout={couponLayout}
          labels={layoutLabels}
          onLayout={setCouponLayout}
        />
        <Button size="sm" color="blue" onClick={() => setCreatingCoupon(true)}>
          <HiPlus className="mr-1 h-4 w-4" />
          {tr("add", couponsDict)}
        </Button>
      </>
    ),
    subscribers: (
      <>
        <LayoutToggle
          layout={subscriberLayout}
          labels={layoutLabels}
          onLayout={setSubscriberLayout}
        />
        <Button size="sm" color="blue" onClick={() => setAssigning(true)}>
          <HiPlus className="mr-1 h-4 w-4" />
          {tr("assign", subscribersDict)}
        </Button>
      </>
    ),
  };

  const panels: Record<ProductTab, ReactNode> = {
    summary: <SummaryTab product={product} dict={productsDict} lang={lang} />,
    plans: <PlansTab product={product} dict={productsDict} lang={lang} />,
    promotions: (
      <PromotionsTab
        product={product}
        filters={couponFilters}
        layout={couponLayout}
        creating={creatingCoupon}
        onCreatingDone={() => setCreatingCoupon(false)}
        dict={productsDict}
        lang={lang}
      />
    ),
    subscribers: (
      <SubscribersTab
        product={product}
        filters={subscriberFilters}
        layout={subscriberLayout}
        assigning={assigning}
        onAssigningDone={() => setAssigning(false)}
        dict={productsDict}
        lang={lang}
      />
    ),
  };

  const title = current?.name ?? product;

  return (
    <SettingsPageShell
      breadcrumbDict={dict?.breadcrumb as I18nRecord}
      lang={lang}
      path={["user", "settings", "products"]}
      icon={HiOutlineCube}
      title={
        <span className="flex items-center gap-3">
          {title}
          {current && (
            <StateBadge active={current.status === "ACTIVE"}>
              {trDynamic(`statuses.${current.status}`, productsDict)}
            </StateBadge>
          )}
        </span>
      }
      description={current?.description ?? tr("description", productsDict)}
      filters={current ? filters[tab] : undefined}
      actions={
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            as={Link}
            href={`/${lang}/users/settings/products`}
            size="sm"
            color="light"
          >
            <HiArrowLeft className="mr-1 h-4 w-4" />
            {tr("back", productsDict)}
          </Button>
          {current && (
            <Button size="sm" color="light" onClick={() => setEditing(true)}>
              <HiPencil className="mr-1 h-4 w-4" />
              {tr("edit", productsDict)}
            </Button>
          )}
          {current && actions[tab]}
        </div>
      }
    >
      <PlatformOwnerOnly dict={productsDict}>
        {isLoading && <Loading />}
        {error && (
          <Alert color="failure">
            {refusalText(error, tr("loadError", productsDict))}
          </Alert>
        )}
        {!isLoading && !error && !current && (
          <Alert color="warning">
            {tr("notFound", productsDict, { code: product })}
          </Alert>
        )}
        {current && (
          <>
            <TabButtons
              tabs={PRODUCT_TABS.map((id) => ({
                id,
                label: trDynamic(`tabs.${id}`, productsDict),
              }))}
              activeTab={tab}
              onTabChange={setTab}
              className="max-w-3xl"
              pill
            />
            <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1">
              {panels[tab]}
            </div>
            <ProductFormModal
              show={editing}
              editing={current}
              onClose={() => setEditing(false)}
              onCreate={create}
              onUpdate={update}
              dict={productsDict}
            />
          </>
        )}
      </PlatformOwnerOnly>
    </SettingsPageShell>
  );
}
