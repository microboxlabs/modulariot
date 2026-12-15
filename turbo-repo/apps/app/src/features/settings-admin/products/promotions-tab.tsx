"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Alert, Badge, Button, DropdownItem } from "flowbite-react";
import { HiOutlineTicket, HiPencil, HiX } from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import {
  CARD,
  CARD_BUTTON,
  RowMenu,
} from "@/features/integration-config/components/integration-row";
import { toast } from "sonner";
import CatalogTable from "@/features/common/components/catalog-table";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import CouponCodesDrawer from "./coupon-codes-drawer";
import CouponFormModal from "./coupon-form-modal";
import { refusalText, useCoupons, useOffers } from "./products-api";
import {
  couponValueText,
  filterCoupons,
  formatDate,
  usesText,
  type CouponFilters,
} from "./products-view";
import type { Coupon } from "./products.types";
import { useAmountFormat } from "./amount-format";
import {
  CARD_GRID,
  EmptyCard,
  Loading,
  PlanLabel,
  StateBadge,
} from "./products-ui";

interface PromotionsTabProps {
  readonly product: string;
  readonly filters: CouponFilters;
  readonly layout: CatalogLayout;
  /** The page's "new coupon" button was pressed. */
  readonly creating: boolean;
  readonly onCreatingDone: () => void;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

/** The product's coupons; a coupon opens its codes and redemptions. */
export default function PromotionsTab({
  product,
  filters,
  layout,
  creating,
  onCreatingDone,
  dict,
  lang,
}: PromotionsTabProps) {
  const couponsDict = (dict?.coupons as I18nRecord) ?? {};
  const { coupons, isLoading, error, create, update, deactivate, reload } =
    useCoupons(product);
  const {
    offers,
    isLoading: offersLoading,
    error: offersError,
  } = useOffers(product);
  const plansDict = (dict?.plans as I18nRecord) ?? {};
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [deactivating, setDeactivating] = useState<Coupon | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const visible = useMemo(
    () => filterCoupons(coupons, filters),
    [coupons, filters]
  );
  const open = coupons.find((coupon) => coupon.id === openId) ?? null;
  const filtered =
    filters.state !== "" || filters.type !== "" || filters.text.trim() !== "";

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await deactivate(deactivating.id);
      toast.success(
        tr("deactivated", couponsDict, { name: deactivating.name })
      );
      setDeactivating(null);
    } catch (err) {
      toast.error(refusalText(err, tr("deactivateError", couponsDict)));
    } finally {
      setBusy(false);
    }
  };

  const row: RowActions = {
    onOpen: (coupon) => setOpenId(coupon.id),
    onEdit: setEditing,
    onDeactivate: setDeactivating,
  };

  return (
    <>
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", couponsDict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && !error && visible.length === 0 && (
        <EmptyCard>
          {filtered ? tr("noMatches", couponsDict) : tr("empty", couponsDict)}
        </EmptyCard>
      )}
      {visible.length > 0 && (
        <CouponsList
          coupons={visible}
          layout={layout}
          actions={row}
          offerName={(code) =>
            offers.find((offer) => offer.code === code)?.name ?? code
          }
          dict={couponsDict}
          lang={lang}
        />
      )}

      <CouponFormModal
        show={creating || editing !== null}
        editing={editing}
        offers={offers}
        offersLoading={offersLoading}
        offersError={
          offersError
            ? refusalText(offersError, tr("loadError", plansDict))
            : null
        }
        onClose={() => {
          setEditing(null);
          onCreatingDone();
        }}
        onCreate={create}
        onUpdate={update}
        dict={couponsDict}
        currencyDict={(dict?.currency as I18nRecord) ?? {}}
        lang={lang}
      />
      <ConfirmationModal
        isOpen={deactivating !== null}
        onClose={() => setDeactivating(null)}
        onConfirm={() => void confirmDeactivate()}
        title={tr("deactivateTitle", couponsDict, {
          name: deactivating?.name ?? "",
        })}
        description={tr("deactivateBody", couponsDict)}
        confirmLabel={tr("deactivate", couponsDict)}
        isProcessing={busy}
      />
      <CouponCodesDrawer
        product={product}
        coupon={open}
        onClose={() => setOpenId(null)}
        onChanged={() => void reload()}
        dict={dict}
        lang={lang}
      />
    </>
  );
}

interface RowActions {
  readonly onOpen: (coupon: Coupon) => void;
  readonly onEdit: (coupon: Coupon) => void;
  readonly onDeactivate: (coupon: Coupon) => void;
}

function validity(coupon: Coupon, lang: string): ReactNode {
  if (!coupon.validFrom && !coupon.validUntil) return "—";
  const day = (value: string | null) => (
    <span className="whitespace-nowrap">
      {value ? formatDate(value, lang) : "…"}
    </span>
  );
  return (
    <>
      {day(coupon.validFrom)} – {day(coupon.validUntil)}
    </>
  );
}

function CouponsList({
  coupons,
  layout,
  actions,
  offerName,
  dict,
  lang,
}: Readonly<{
  coupons: readonly Coupon[];
  layout: CatalogLayout;
  actions: RowActions;
  offerName: (code: string) => string;
  /** `products.coupons` subtree. */
  dict: I18nRecord;
  lang: string;
}>) {
  const { decimals } = useAmountFormat(lang);
  const value = (coupon: Coupon) => {
    if (coupon.type === "COURTESY") return tr("courtesyValue", dict);
    const currencyDecimals = coupon.currency
      ? decimals.get(coupon.currency)
      : undefined;
    return couponValueText(
      coupon,
      lang,
      tr("amountOff", dict),
      currencyDecimals
    );
  };
  const state = (coupon: Coupon) => (
    <StateBadge active={coupon.active}>
      {trDynamic(`states.${coupon.active ? "active" : "inactive"}`, dict)}
    </StateBadge>
  );
  const buttons = (coupon: Coupon) => (
    <div className="flex flex-wrap justify-end gap-2">
      <Button size="xs" color="blue" onClick={() => actions.onOpen(coupon)}>
        <HiOutlineTicket className="mr-1 h-3.5 w-3.5" />
        {tr("open", dict)}
      </Button>
      <Button size="xs" color="light" onClick={() => actions.onEdit(coupon)}>
        <HiPencil className="mr-1 h-3.5 w-3.5" />
        {tr("edit", dict)}
      </Button>
      {coupon.active && (
        <Button
          size="xs"
          color="light"
          onClick={() => actions.onDeactivate(coupon)}
        >
          <HiX className="mr-1 h-3.5 w-3.5" />
          {tr("deactivate", dict)}
        </Button>
      )}
    </div>
  );

  if (layout === "list") {
    return (
      <CatalogTable
        columns={[
          tr("columns.name", dict),
          tr("columns.type", dict),
          tr("columns.value", dict),
          tr("columns.months", dict),
          tr("columns.offers", dict),
          tr("columns.validity", dict),
          tr("columns.uses", dict),
          tr("columns.state", dict),
          "",
        ]}
      >
        {coupons.map((coupon) => (
          <tr
            key={coupon.id}
            className="border-t border-gray-200 dark:border-gray-700"
          >
            <td className="px-4 py-2 font-medium text-gray-900 dark:text-white">
              {coupon.name}
            </td>
            <td className="px-4 py-2">
              {trDynamic(`types.${coupon.type}`, dict)}
            </td>
            <td className="px-4 py-2">{value(coupon)}</td>
            <td className="px-4 py-2">{coupon.months}</td>
            <td className="px-4 py-2">
              <span className="flex flex-col gap-0.5">
                {coupon.offers.map((code) => (
                  <PlanLabel key={code} name={offerName(code)} code={code} />
                ))}
              </span>
            </td>
            <td className="px-4 py-2">{validity(coupon, lang)}</td>
            <td className="px-4 py-2">
              {usesText(coupon.redemptions, coupon.maxRedemptions)}
            </td>
            <td className="px-4 py-2">{state(coupon)}</td>
            <td className="px-4 py-2">{buttons(coupon)}</td>
          </tr>
        ))}
      </CatalogTable>
    );
  }

  return (
    <div className={CARD_GRID}>
      {coupons.map((coupon) => (
        <article
          key={coupon.id}
          className={twMerge(CARD, "gap-3 p-4", !coupon.active && "opacity-75")}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => actions.onOpen(coupon)}
                className={CARD_BUTTON}
              >
                {coupon.name}
              </button>
              <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                {trDynamic(`types.${coupon.type}`, dict)} ·{" "}
                {tr("months", dict, { months: String(coupon.months) })}
              </p>
            </div>
            {state(coupon)}
            <div className="relative shrink-0">
              <RowMenu
                dict={{
                  menu: { label: tr("menu", dict, { name: coupon.name }) },
                }}
              >
                <DropdownItem
                  icon={HiOutlineTicket}
                  onClick={() => actions.onOpen(coupon)}
                >
                  {tr("open", dict)}
                </DropdownItem>
                <DropdownItem
                  icon={HiPencil}
                  onClick={() => actions.onEdit(coupon)}
                >
                  {tr("edit", dict)}
                </DropdownItem>
                {coupon.active && (
                  <DropdownItem
                    icon={HiX}
                    onClick={() => actions.onDeactivate(coupon)}
                  >
                    {tr("deactivate", dict)}
                  </DropdownItem>
                )}
              </RowMenu>
            </div>
          </div>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white">
            {value(coupon)}
          </p>
          <div className="flex flex-wrap gap-1">
            {coupon.offers.map((code) => (
              <Badge key={code} color="info">
                <PlanLabel name={offerName(code)} code={code} />
              </Badge>
            ))}
          </div>
          <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-gray-100 pt-3 text-sm dark:border-gray-700/60">
            <div>
              <dt className="text-xs text-gray-500 dark:text-gray-400">
                {tr("columns.uses", dict)}
              </dt>
              <dd className="tabular-nums text-gray-900 dark:text-white">
                {usesText(coupon.redemptions, coupon.maxRedemptions)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500 dark:text-gray-400">
                {tr("columns.validity", dict)}
              </dt>
              <dd className="text-gray-900 dark:text-white">
                {validity(coupon, lang)}
              </dd>
            </div>
          </dl>
        </article>
      ))}
    </div>
  );
}
