"use client";

import { useState } from "react";
import { Badge, Button, Spinner } from "flowbite-react";
import { HiOutlineTicket } from "react-icons/hi";
import { toast } from "sonner";
import CatalogTable from "@/features/common/components/catalog-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import PromoCodeForm from "./promo-code-form";
import {
  refusalText,
  TRAMA_PRODUCT,
  usePromoCodes,
  useProductOffers,
  type PromoCode,
} from "./product-billing";

interface PromoCodesSectionProps {
  /** `pages.userSettings.platform.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

const COLUMNS = [
  "code",
  "offers",
  "introPrice",
  "introMonths",
  "redemptions",
  "validity",
  "status",
  "",
] as const;

function formatDate(iso: string | null, lang: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-CL", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

interface PromoRowProps {
  readonly promo: PromoCode;
  readonly onDeactivate: (code: string) => Promise<void>;
  readonly dict: I18nRecord;
  readonly lang: string;
}

function PromoRow({ promo, onDeactivate, dict, lang }: PromoRowProps) {
  const [isConfirming, setConfirming] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const numbers = new Intl.NumberFormat(lang);

  const confirm = async () => {
    setBusy(true);
    try {
      await onDeactivate(promo.code);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <tr className="border-t border-gray-200 dark:border-gray-700">
      <td className="px-4 py-2 font-mono text-gray-900 dark:text-white">
        {promo.code}
      </td>
      <td className="px-4 py-2">{promo.offers.join(", ")}</td>
      <td className="px-4 py-2">{numbers.format(promo.introPrice)}</td>
      <td className="px-4 py-2">{promo.introMonths}</td>
      <td className="px-4 py-2">
        {promo.redemptions} / {promo.maxRedemptions ?? "∞"}
      </td>
      <td className="px-4 py-2">
        {formatDate(promo.validFrom, lang)} –{" "}
        {formatDate(promo.validUntil, lang)}
      </td>
      <td className="px-4 py-2">
        <Badge color={promo.active ? "success" : "gray"}>
          {promo.active ? tr("active", dict) : tr("inactive", dict)}
        </Badge>
      </td>
      <td className="px-4 py-2">
        {promo.active && !isConfirming && (
          <Button size="xs" color="light" onClick={() => setConfirming(true)}>
            {tr("deactivate", dict)}
          </Button>
        )}
        {promo.active && isConfirming && (
          <div className="flex gap-2">
            <Button
              size="xs"
              color="failure"
              disabled={isBusy}
              onClick={() => void confirm()}
            >
              {tr("deactivateConfirm", dict)}
            </Button>
            <Button
              size="xs"
              color="light"
              disabled={isBusy}
              onClick={() => setConfirming(false)}
            >
              {tr("cancel", dict)}
            </Button>
          </div>
        )}
      </td>
    </tr>
  );
}

/** Trama's discount codes: the list, deactivation, and the form that creates one. */
export default function PromoCodesSection({
  dict: productsDict,
  lang,
}: PromoCodesSectionProps) {
  const dict = (productsDict?.promoCodes as I18nRecord) ?? {};
  const { codes, isLoading, error, create, deactivate } =
    usePromoCodes(TRAMA_PRODUCT);
  const {
    offers,
    error: offersError,
    isLoading: offersLoading,
  } = useProductOffers(TRAMA_PRODUCT);
  const columns = COLUMNS.map((key) =>
    key ? trDynamic(`columns.${key}`, dict) : ""
  );

  const onDeactivate = async (code: string) => {
    try {
      await deactivate(code);
      toast.success(tr("deactivated", dict, { code }));
    } catch (err) {
      toast.error(refusalText(err, tr("deactivateError", dict)));
    }
  };

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center gap-2">
        <HiOutlineTicket className="h-5 w-5 text-blue-500" />
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
          {tr("title", dict)}
        </h2>
      </div>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {tr("description", dict)}
      </p>

      {isLoading && <Spinner size="sm" className="mt-3" />}
      {error && (
        <p className="mt-3 text-sm text-red-600 dark:text-red-400">
          {tr("loadError", dict)}
        </p>
      )}
      {!isLoading && !error && (
        <div className="mt-4">
          <CatalogTable columns={columns}>
            {codes.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-6 text-center text-sm text-gray-500"
                >
                  {tr("empty", dict)}
                </td>
              </tr>
            )}
            {codes.map((promo) => (
              <PromoRow
                key={promo.code}
                promo={promo}
                onDeactivate={onDeactivate}
                dict={dict}
                lang={lang}
              />
            ))}
          </CatalogTable>
        </div>
      )}

      <PromoCodeForm
        offers={offers}
        offersLoading={offersLoading}
        offersFailed={offersError !== null}
        onCreate={create}
        dict={dict}
      />
    </section>
  );
}
