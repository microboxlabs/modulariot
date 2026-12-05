"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Alert, Button } from "flowbite-react";
import {
  HiOutlineAdjustments,
  HiOutlineChartPie,
  HiOutlineCollection,
  HiOutlineCube,
  HiOutlineTicket,
  HiOutlineUserGroup,
  HiPlus,
} from "react-icons/hi";
import { Breadcrumb } from "@/features/common/components/Breadcrumb/Breadcrumb";
import FilterSearch from "@/features/common/components/filter-search";
import LayoutToggle from "@/features/common/components/layout-toggle";
import SectionMenu, {
  type SectionMenuEntry,
} from "@/features/common/components/section-menu";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import DefinitionsTab from "./definitions-tab";
import {
  ProductDescription,
  ProductStatusSwitch,
  ProductTitle,
} from "./product-header";
import PlansTab from "./plans-tab";
import PromotionsTab from "./promotions-tab";
import SubscribersTab from "./subscribers-tab";
import SummaryTab from "./summary-tab";
import {
  NO_SUBSCRIBER_FILTERS,
  productUpdate,
  refusalText,
  useOffers,
  useProducts,
  type SubscriberFilters,
} from "./products-api";
import {
  NO_COUPON_FILTERS,
  type CouponFilters,
  type OfferStateFilter,
} from "./products-view";
import {
  COUPON_TYPES,
  PLAN_SOURCES,
  SUBSCRIBER_STATUSES,
  type CouponType,
  type UpdateProductRequest,
} from "./products.types";
import { Loading, PlatformOwnerOnly, SingleFilter } from "./products-ui";
import { useStoredLayout } from "./use-stored-layout";

export const PRODUCT_SECTIONS = [
  "summary",
  "plans",
  "definitions",
  "promotions",
  "subscribers",
] as const;
export type ProductSection = (typeof PRODUCT_SECTIONS)[number];

const SECTION_ICONS: Record<
  ProductSection,
  SectionMenuEntry<ProductSection>["icon"]
> = {
  summary: HiOutlineChartPie,
  plans: HiOutlineCollection,
  definitions: HiOutlineAdjustments,
  promotions: HiOutlineTicket,
  subscribers: HiOutlineUserGroup,
};

const SECTION_GROUPS: Partial<Record<ProductSection, string>> = {
  plans: "catalog",
  definitions: "catalog",
  promotions: "customers",
  subscribers: "customers",
};

/** The section in `?section=` (or the older `?tab=`); Resumen when absent or unknown. */
export function productSectionOf(params: URLSearchParams): ProductSection {
  const value = params.get("section") ?? params.get("tab");
  return PRODUCT_SECTIONS.find((section) => section === value) ?? "summary";
}

/** The breadcrumb's last crumb is the product's name, not a dictionary key. */
const PRODUCT_CRUMB = "__product";

interface ProductDetailContentProps {
  readonly product: string;
  /** `pages.userSettings` subtree. */
  readonly dict: I18nRecord;
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/** Settings › Products › one product: a menu of its sections beside the chosen one. */
export default function ProductDetailContent({
  product,
  dict,
  rootDict,
  lang,
}: ProductDetailContentProps) {
  const productsDict = (dict?.products as I18nRecord) ?? {};
  const sectionsDict = (productsDict?.sections as I18nRecord) ?? {};
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const section = productSectionOf(params);
  const setSection = (next: ProductSection) => {
    if (next === section) return;
    const query = new URLSearchParams(params);
    if (next === "summary") query.delete("section");
    else query.set("section", next);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const { products, isLoading, error, update } = useProducts();
  const current = products.find((p) => p.code === product) ?? null;
  const { offers } = useOffers(product);
  const save = (patch: Partial<UpdateProductRequest>) =>
    current
      ? update(current.code, productUpdate(current, patch))
      : Promise.resolve(null);

  const [planState, setPlanState] = useState<OfferStateFilter>("");
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [couponFilters, setCouponFilters] =
    useState<CouponFilters>(NO_COUPON_FILTERS);
  const [couponLayout, setCouponLayout] = useStoredLayout("coupons", "cards");
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [subscriberFilters, setSubscriberFilters] = useState<SubscriberFilters>(
    () => ({ ...NO_SUBSCRIBER_FILTERS, text: params.get("q") ?? "" })
  );
  const [subscriberLayout, setSubscriberLayout] = useStoredLayout(
    "subscribers",
    "list"
  );
  const [assigning, setAssigning] = useState(false);

  const plansDict = (productsDict?.plans as I18nRecord) ?? {};
  const couponsDict = (productsDict?.coupons as I18nRecord) ?? {};
  const subscribersDict = (productsDict?.subscribers as I18nRecord) ?? {};
  const layoutLabels = {
    cards: tr("viewCards", productsDict),
    list: tr("viewList", productsDict),
  };
  const groupsDict = (sectionsDict?.groups as I18nRecord) ?? {};
  const sections: SectionMenuEntry<ProductSection>[] = PRODUCT_SECTIONS.map(
    (id) => {
      const group = SECTION_GROUPS[id];
      return {
        id,
        label: trDynamic(`${id}.label`, sectionsDict),
        description: trDynamic(`${id}.description`, sectionsDict),
        icon: SECTION_ICONS[id],
        group: group ? trDynamic(group, groupsDict) : undefined,
      };
    }
  );

  const filters: Partial<Record<ProductSection, ReactNode>> = {
    plans: (
      <SingleFilter
        id="plan-state"
        label={tr("filters.status", productsDict)}
        options={(["current", "archived"] as const).map((state) => ({
          value: state,
          label: trDynamic(`states.${state}`, plansDict),
        }))}
        value={planState}
        onChange={(state) => setPlanState(state as OfferStateFilter)}
        rootDict={rootDict}
      />
    ),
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

  const actions: Partial<Record<ProductSection, ReactNode>> = {
    plans: (
      <Button size="sm" color="blue" onClick={() => setCreatingPlan(true)}>
        <HiPlus className="mr-1 h-4 w-4" />
        {tr("add", plansDict)}
      </Button>
    ),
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

  const panels: Record<ProductSection, ReactNode> = {
    summary: (
      <SummaryTab
        product={product}
        dict={productsDict}
        lang={lang}
        onOpenPromotions={() => setSection("promotions")}
      />
    ),
    plans: current && (
      <PlansTab
        product={current}
        state={planState}
        creating={creatingPlan}
        onCreate={() => setCreatingPlan(true)}
        onCreatingDone={() => setCreatingPlan(false)}
        onDefine={() => setSection("definitions")}
        dict={productsDict}
        lang={lang}
      />
    ),
    definitions: current && (
      <DefinitionsTab
        key={JSON.stringify([
          current.limitDefinitions,
          current.featureDefinitions,
        ])}
        product={current}
        onSave={save}
        dict={productsDict}
      />
    ),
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

  const breadcrumbDict = {
    ...(dict?.breadcrumb as I18nRecord),
    [PRODUCT_CRUMB]: current?.name ?? product,
  };

  return (
    <SettingsPageShell
      breadcrumbDict={breadcrumbDict}
      lang={lang}
      path={["user", "settings", "products", PRODUCT_CRUMB]}
      breadcrumb={
        <Breadcrumb
          dict={breadcrumbDict}
          lang={lang}
          path={["user", "settings", "products", PRODUCT_CRUMB]}
          crumbHrefs={[
            undefined,
            undefined,
            `/${lang}/users/settings/products`,
          ]}
          disableLinks
        />
      }
      icon={HiOutlineCube}
      title={
        current ? (
          <ProductTitle product={current} onSave={save} dict={productsDict} />
        ) : (
          product
        )
      }
      description={
        current ? (
          <ProductDescription
            product={current}
            onSave={save}
            dict={productsDict}
          />
        ) : (
          tr("description", productsDict)
        )
      }
      filters={current ? filters[section] : undefined}
      actions={
        current && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ProductStatusSwitch
              product={current}
              onSave={save}
              dict={productsDict}
            />
            {actions[section]}
          </div>
        )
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
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 max-md:content-start max-md:overflow-y-auto md:grid-cols-[320px_1fr]">
            <SectionMenu
              title={tr("title", sectionsDict)}
              sections={sections}
              selected={section}
              onSelect={setSection}
            />
            <div className="-m-1 flex min-h-0 flex-col gap-4 p-1 md:overflow-y-auto">
              <div hidden={section !== "definitions"}>{panels.definitions}</div>
              {section !== "definitions" && panels[section]}
            </div>
          </div>
        )}
      </PlatformOwnerOnly>
    </SettingsPageShell>
  );
}
