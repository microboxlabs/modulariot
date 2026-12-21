"use client";

import { useState } from "react";
import { useDebounce } from "use-debounce";
import { Alert, Button, Select } from "flowbite-react";
import {
  HiOutlineClipboardCopy,
  HiOutlineTicket,
  HiPlus,
  HiSparkles,
  HiX,
} from "react-icons/hi";
import { toast } from "sonner";
import BaseTable from "@/features/common/components/base-table/base-table";
import { useProductDictionary } from "./product-dictionary";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import FilterSearch from "@/features/common/components/filter-search";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import { useAmountFormat } from "./amount-format";
import { useStoredLayout } from "./use-stored-layout";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { SettingsDrawerShell } from "@/features/common/components/settings-drawer/settings-drawer-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { BatchModal, CodeFormModal, copyToClipboard } from "./code-modals";
import {
  PAGE_SIZE,
  SEARCH_DELAY_MS,
  refusalText,
  useOfferNames,
  usePromotionCodes,
  useRedemptions,
  type CodeFilters,
} from "./products-api";
import {
  couponValueText,
  formatDate,
  formatDateTime,
  usesText,
} from "./products-view";
import type { Coupon, PromotionCode, Redemption } from "./products.types";
import {
  EmptyCard,
  Facts,
  Loading,
  Pager,
  PlanLabel,
  StateBadge,
} from "./products-ui";

interface CouponCodesDrawerProps {
  readonly product: string;
  /** The coupon whose codes show; null closes the drawer. */
  readonly coupon: Coupon | null;
  readonly onClose: () => void;
  /** A code was created, generated or deactivated: the coupon's counts may change. */
  readonly onChanged: () => void;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

type DrawerTab = "codes" | "redemptions";

/** A coupon's codes (create, generate, restrict, deactivate) and its redemptions. */
export default function CouponCodesDrawer({
  product,
  coupon,
  onClose,
  onChanged,
  dict,
  lang,
}: CouponCodesDrawerProps) {
  const codesDict = (dict?.codes as I18nRecord) ?? {};
  const couponsDict = (dict?.coupons as I18nRecord) ?? {};
  return (
    <SettingsDrawerShell
      show={coupon !== null}
      onClose={onClose}
      title={tr("title", codesDict, { name: coupon?.name ?? "" })}
      subtitle={coupon ? trDynamic(`types.${coupon.type}`, couponsDict) : ""}
      closeLabel={tr("close", codesDict)}
      icon={<HiOutlineTicket className="h-5 w-5" />}
      widthClassName="w-[56rem]"
    >
      {coupon && (
        <CouponCodes
          key={coupon.id}
          product={product}
          coupon={coupon}
          onChanged={onChanged}
          dict={dict}
          lang={lang}
        />
      )}
    </SettingsDrawerShell>
  );
}

function CouponCodes({
  product,
  coupon,
  onChanged,
  dict,
  lang,
}: Readonly<{
  product: string;
  coupon: Coupon;
  onChanged: () => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const codesDict = (dict?.codes as I18nRecord) ?? {};
  const couponsDict = (dict?.coupons as I18nRecord) ?? {};
  const [tab, setTab] = useState<DrawerTab>("codes");
  const { decimals } = useAmountFormat(lang);
  const offerName = useOfferNames(product);
  const currencyDecimals = coupon.currency
    ? decimals.get(coupon.currency)
    : undefined;
  const value =
    coupon.type === "COURTESY"
      ? tr("courtesyValue", couponsDict)
      : couponValueText(
          coupon,
          lang,
          tr("amountOff", couponsDict),
          currencyDecimals
        );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Facts
        columns={3}
        facts={[
          { label: tr("columns.value", couponsDict), value },
          {
            label: tr("columns.months", couponsDict),
            value: String(coupon.months),
          },
          {
            label: tr("columns.offers", couponsDict),
            value: (
              <span className="flex flex-col gap-0.5">
                {coupon.offers.map((code) => (
                  <PlanLabel key={code} name={offerName(code)} code={code} />
                ))}
              </span>
            ),
          },
          {
            label: tr("columns.uses", couponsDict),
            value: usesText(coupon.redemptions, coupon.maxRedemptions),
          },
          {
            label: tr("columns.validity", couponsDict),
            value: `${formatDate(coupon.validFrom, lang)} – ${formatDate(coupon.validUntil, lang)}`,
          },
          {
            label: tr("columns.state", couponsDict),
            value: (
              <StateBadge active={coupon.active}>
                {trDynamic(
                  `states.${coupon.active ? "active" : "inactive"}`,
                  couponsDict
                )}
              </StateBadge>
            ),
          },
        ]}
      />
      {!coupon.active && (
        <Alert color="warning">{tr("inactiveCoupon", codesDict)}</Alert>
      )}
      <SegmentedControl
        kind="tabs"
        value={tab}
        onChange={setTab}
        options={[
          { key: "codes", label: tr("tabCodes", codesDict) },
          { key: "redemptions", label: tr("tabRedemptions", codesDict) },
        ]}
      />
      {tab === "codes" ? (
        <CodesPanel
          product={product}
          coupon={coupon}
          onChanged={onChanged}
          dict={dict}
          lang={lang}
        />
      ) : (
        <RedemptionsPanel
          product={product}
          coupon={coupon}
          dict={dict}
          lang={lang}
        />
      )}
    </div>
  );
}

function restrictionOf(code: PromotionCode, anyone: string): string {
  if (code.organization) {
    return `${code.organization.name} (${code.organization.slug})`;
  }
  return code.email ?? anyone;
}

function CodesPanel({
  product,
  coupon,
  onChanged,
  dict,
  lang,
}: Readonly<{
  product: string;
  coupon: Coupon;
  onChanged: () => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const codesDict = (dict?.codes as I18nRecord) ?? {};
  const [filters, setFilters] = useState<CodeFilters>({
    active: "",
    text: "",
  });
  const [searchText] = useDebounce(filters.text, SEARCH_DELAY_MS);
  const [page, setPage] = useState(0);
  const [layout, setLayout] = useStoredLayout("codes", "list");
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deactivating, setDeactivating] = useState<PromotionCode | null>(null);
  const [busy, setBusy] = useState(false);
  const {
    page: codes,
    isLoading,
    error,
    create,
    generate,
    deactivate,
  } = usePromotionCodes(
    product,
    coupon.id,
    { ...filters, text: searchText },
    page
  );
  const filtered = filters.active !== "" || filters.text.trim() !== "";
  const changeFilters = (next: CodeFilters) => {
    setFilters(next);
    setPage(0);
  };

  const afterChange = <T,>(result: T): T => {
    onChanged();
    return result;
  };

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await deactivate(deactivating.code);
      onChanged();
      toast.success(tr("deactivated", codesDict, { code: deactivating.code }));
      setDeactivating(null);
    } catch (err) {
      toast.error(refusalText(err, tr("deactivateError", codesDict)));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async (code: string) => {
    if (await copyToClipboard(code)) {
      toast.success(tr("copied", codesDict, { code }));
    }
  };

  const items = codes?.items ?? [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FilterSearch
            value={filters.text}
            onChange={(text) => changeFilters({ ...filters, text })}
            label={tr("search", codesDict)}
            placeholder={tr("search", codesDict)}
          />
          <Select
            sizing="sm"
            aria-label={tr("state", codesDict)}
            value={filters.active}
            onChange={(e) =>
              changeFilters({
                ...filters,
                active: e.target.value as CodeFilters["active"],
              })
            }
          >
            <option value="">{tr("state", codesDict)}</option>
            <option value="true">{tr("states.true", codesDict)}</option>
            <option value="false">{tr("states.false", codesDict)}</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LayoutToggle
            layout={layout}
            labels={{
              cards: tr("viewCards", dict),
              list: tr("viewList", dict),
            }}
            onLayout={setLayout}
          />
          <Button
            size="sm"
            color="light"
            disabled={!coupon.active}
            onClick={() => setGenerating(true)}
          >
            <HiSparkles className="mr-1 h-4 w-4" />
            {tr("generate", codesDict)}
          </Button>
          <Button
            size="sm"
            color="blue"
            disabled={!coupon.active}
            onClick={() => setCreating(true)}
          >
            <HiPlus className="mr-1 h-4 w-4" />
            {tr("add", codesDict)}
          </Button>
        </div>
      </div>

      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", codesDict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyCard>
          {filtered ? tr("noMatches", codesDict) : tr("empty", codesDict)}
        </EmptyCard>
      )}
      {items.length > 0 && (
        <CodesList
          codes={items}
          sharedLimit={coupon.maxRedemptions}
          layout={layout}
          onCopy={(code) => void copyCode(code)}
          onDeactivate={setDeactivating}
          dict={codesDict}
          lang={lang}
        />
      )}
      {codes && (
        <Pager
          page={page}
          size={PAGE_SIZE}
          total={codes.total}
          onPage={setPage}
          dict={(dict?.subscribers as I18nRecord) ?? {}}
        />
      )}

      <CodeFormModal
        coupon={creating ? coupon.id : null}
        onClose={() => setCreating(false)}
        onCreate={(request) => create(request).then(afterChange)}
        dict={codesDict}
      />
      <BatchModal
        coupon={generating ? coupon.id : null}
        onClose={() => setGenerating(false)}
        onGenerate={(request) => generate(request).then(afterChange)}
        dict={codesDict}
      />
      <ConfirmationModal
        aboveDrawer
        isOpen={deactivating !== null}
        onClose={() => setDeactivating(null)}
        onConfirm={() => void confirmDeactivate()}
        title={tr("deactivateTitle", codesDict, {
          code: deactivating?.code ?? "",
        })}
        description={tr("deactivateBody", codesDict)}
        confirmLabel={tr("deactivate", codesDict)}
        isProcessing={busy}
      />
    </div>
  );
}

function CodesList({
  codes,
  sharedLimit,
  layout,
  onCopy,
  onDeactivate,
  dict,
  lang,
}: Readonly<{
  codes: readonly PromotionCode[];
  sharedLimit: number | null;
  layout: CatalogLayout;
  onCopy: (code: string) => void;
  onDeactivate: (code: PromotionCode) => void;
  /** `products.codes` subtree. */
  dict: I18nRecord;
  lang: string;
}>) {
  const rootDict = useProductDictionary();
  const anyone = tr("anyone", dict);
  const usage = (code: PromotionCode) =>
    code.maxRedemptions === null && sharedLimit !== null
      ? tr("sharedLimit", dict, {
          used: String(code.redemptions),
          limit: String(sharedLimit),
        })
      : usesText(code.redemptions, code.maxRedemptions);
  const state = (code: PromotionCode) => (
    <StateBadge active={code.active}>
      {code.active ? tr("active", dict) : tr("inactive", dict)}
    </StateBadge>
  );
  const buttons = (code: PromotionCode) => (
    <div className="flex justify-end gap-2">
      <Button
        size="xs"
        color="light"
        aria-label={`${tr("copy", dict)} ${code.code}`}
        onClick={() => onCopy(code.code)}
      >
        <HiOutlineClipboardCopy className="h-3.5 w-3.5" />
      </Button>
      {code.active && (
        <Button size="xs" color="light" onClick={() => onDeactivate(code)}>
          <HiX className="mr-1 h-3.5 w-3.5" />
          {tr("deactivate", dict)}
        </Button>
      )}
    </div>
  );

  if (layout === "list") {
    return (
      <BaseTable
        dense
        dictionary={rootDict}
        label={tr("tabCodes", dict)}
        rows={codes}
        rowKey={(code) => String(code.id)}
        columns={[
          {
            key: "code",
            label: tr("columns.code", dict),
            value: (code) => code.code,
            sortable: false,
            render: (code) => (
              <div className="whitespace-nowrap font-mono text-gray-900 dark:text-white">
                {code.code}
              </div>
            ),
          },
          {
            key: "uses",
            label: tr("columns.uses", dict),
            value: (code) => code.redemptions,
            sortable: false,
            render: usage,
          },
          {
            key: "restriction",
            label: tr("columns.restriction", dict),
            value: (code) => restrictionOf(code, anyone),
            sortable: false,
          },
          {
            key: "expires",
            label: tr("columns.expires", dict),
            value: (code) => code.expiresAt,
            sortable: false,
            render: (code) => formatDate(code.expiresAt, lang),
          },
          {
            key: "state",
            label: tr("columns.state", dict),
            value: (code) => Number(code.active),
            sortable: false,
            render: state,
          },
          {
            key: "actions",
            label: "",
            value: () => null,
            sortable: false,
            render: buttons,
          },
        ]}
      />
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3">
      {codes.map((code) => (
        <div
          key={code.id}
          className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-sm font-semibold text-gray-900 dark:text-white">
              {code.code}
            </span>
            {state(code)}
          </div>
          <Facts
            facts={[
              {
                label: tr("columns.uses", dict),
                value: usage(code),
              },
              {
                label: tr("columns.expires", dict),
                value: formatDate(code.expiresAt, lang),
              },
              {
                label: tr("columns.restriction", dict),
                value: restrictionOf(code, anyone),
              },
            ]}
          />
          {buttons(code)}
        </div>
      ))}
    </div>
  );
}

function redemptionResult(
  redemption: Redemption,
  dict: I18nRecord,
  lang: string
): string {
  if (redemption.subscriptionId) return tr("subscription", dict);
  if (redemption.planValidUntil) {
    return tr("planUntil", dict, {
      date: formatDate(redemption.planValidUntil, lang),
    });
  }
  return "—";
}

function RedemptionsPanel({
  product,
  coupon,
  dict,
  lang,
}: Readonly<{
  product: string;
  coupon: Coupon;
  dict: I18nRecord;
  lang: string;
}>) {
  const rootDict = useProductDictionary();
  const redemptionsDict =
    ((dict?.codes as I18nRecord)?.redemptions as I18nRecord) ?? {};
  const offerName = useOfferNames(product);
  const [text, setText] = useState("");
  const [searchText] = useDebounce(text, SEARCH_DELAY_MS);
  const [page, setPage] = useState(0);
  const {
    page: redemptions,
    isLoading,
    error,
  } = useRedemptions(product, coupon.id, searchText, page);
  const items = redemptions?.items ?? [];

  return (
    <div className="flex flex-col gap-3">
      <FilterSearch
        value={text}
        onChange={(next) => {
          setText(next);
          setPage(0);
        }}
        label={tr("search", redemptionsDict)}
        placeholder={tr("search", redemptionsDict)}
      />
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", redemptionsDict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyCard>{tr("empty", redemptionsDict)}</EmptyCard>
      )}
      {items.length > 0 && (
        <BaseTable
          dense
          dictionary={rootDict}
          label={tr("codes.tabRedemptions", dict)}
          rows={items}
          rowKey={(redemption) => String(redemption.id)}
          columns={[
            {
              key: "code",
              label: tr("columns.code", redemptionsDict),
              value: (redemption) => redemption.code,
              sortable: false,
              render: (redemption) => (
                <div className="whitespace-nowrap font-mono">
                  {redemption.code}
                </div>
              ),
            },
            {
              key: "organization",
              label: tr("columns.organization", redemptionsDict),
              value: (redemption) => redemption.organization.name,
              sortable: false,
              render: (redemption) => (
                <>
                  {redemption.organization.name}{" "}
                  <span className="text-xs text-gray-500">
                    ({redemption.organization.slug})
                  </span>
                </>
              ),
            },
            {
              key: "offer",
              label: tr("columns.offer", redemptionsDict),
              value: (redemption) => redemption.offer,
              sortable: false,
              render: (redemption) =>
                redemption.offer ? (
                  <PlanLabel
                    name={offerName(redemption.offer)}
                    code={redemption.offer}
                  />
                ) : (
                  "—"
                ),
            },
            {
              key: "result",
              label: tr("columns.result", redemptionsDict),
              value: () => null,
              sortable: false,
              render: (redemption) =>
                redemptionResult(redemption, redemptionsDict, lang),
            },
            {
              key: "by",
              label: tr("columns.by", redemptionsDict),
              value: (redemption) => redemption.redeemedBy,
              sortable: false,
              render: (redemption) => redemption.redeemedBy ?? "—",
            },
            {
              key: "at",
              label: tr("columns.at", redemptionsDict),
              value: (redemption) => redemption.redeemedAt,
              sortable: false,
              render: (redemption) =>
                formatDateTime(redemption.redeemedAt, lang),
            },
          ]}
        />
      )}
      {redemptions && (
        <Pager
          page={page}
          size={PAGE_SIZE}
          total={redemptions.total}
          onPage={setPage}
          dict={(dict?.subscribers as I18nRecord) ?? {}}
        />
      )}
    </div>
  );
}
