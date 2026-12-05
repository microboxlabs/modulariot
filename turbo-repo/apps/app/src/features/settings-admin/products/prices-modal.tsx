"use client";

import { useState } from "react";
import { Button, Checkbox, Label, Select, TextInput } from "flowbite-react";
import { HiPlus, HiTrash } from "react-icons/hi";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText } from "./products-api";
import { pricesProblem, toPrices, type PriceDraft } from "./products-form";
import type { Price, PriceInput, PricePeriod } from "./products.types";
import { ErrorText } from "./products-ui";

/** `ProductOffers.PROVIDERS`. */
export const PAYMENT_PROVIDERS = ["MERCADOPAGO"] as const;
const PERIODS: readonly PricePeriod[] = ["MONTHLY", "ANNUAL"];

let nextKey = 0;
function newKey(): string {
  nextKey += 1;
  return `price-${nextKey}`;
}

function draftsOf(prices: readonly Price[]): PriceDraft[] {
  return prices
    .filter((price) => price.active)
    .map((price) => ({
      key: newKey(),
      currency: price.currency,
      period: price.period,
      amount: String(price.amount),
      providers: price.providers,
    }));
}

interface PricesModalProps {
  readonly offer: { readonly code: string; readonly name: string } | null;
  readonly prices: readonly Price[];
  readonly onClose: () => void;
  readonly onSave: (
    prices: readonly PriceInput[],
    initialIds: readonly number[]
  ) => Promise<boolean>;
  /** `products.plans` subtree. */
  readonly dict: I18nRecord;
}

/** Replace a plan's active prices. */
export default function PricesModal(props: PricesModalProps) {
  if (!props.offer) return null;
  return <PricesForm key={props.offer.code} {...props} />;
}

function PricesForm({
  offer,
  prices,
  onClose,
  onSave,
  dict: plansDict,
}: PricesModalProps) {
  const dict = (plansDict?.editor as I18nRecord) ?? {};
  const [rows, setRows] = useState<PriceDraft[]>(() => draftsOf(prices));
  const [initialIds] = useState(() =>
    prices.filter((price) => price.active).map((price) => price.id)
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = offer?.name ?? "";
  const providers = [
    ...new Set([
      ...PAYMENT_PROVIDERS,
      ...prices.flatMap((price) => price.providers),
    ]),
  ];

  const change = (key: string, patch: Partial<PriceDraft>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const toggleProvider = (row: PriceDraft, provider: string) =>
    change(row.key, {
      providers: row.providers.includes(provider)
        ? row.providers.filter((p) => p !== provider)
        : [...row.providers, provider],
    });

  const add = () =>
    setRows([
      ...rows,
      {
        key: newKey(),
        currency: rows[0]?.currency ?? "CLP",
        period: "MONTHLY",
        amount: "",
        providers: [...PAYMENT_PROVIDERS],
      },
    ]);

  const submit = async () => {
    const result = toPrices(rows);
    setRefusal(null);
    if (!result.ok) {
      const { row, error } = pricesProblem(result.error);
      setProblem(trDynamic(`errors.${error}`, dict, { row: String(row + 1) }));
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      if (!(await onSave(result.value, initialIds))) {
        setRefusal(tr("changed", dict));
        return;
      }
      toast.success(tr("saved", dict, { offer: name }));
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={tr("title", dict, { offer: name })}
      subtitle={tr("help", dict)}
      submitLabel={tr("save", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="3xl"
    >
      <div className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <div
            key={row.key}
            className="grid grid-cols-1 items-end gap-3 rounded-lg border border-gray-200 p-3 md:grid-cols-[6rem_9rem_1fr_auto_auto] dark:border-gray-700"
          >
            <div>
              <Label htmlFor={`${row.key}-currency`}>
                {tr("currency", dict)}
              </Label>
              <TextInput
                id={`${row.key}-currency`}
                aria-label={`${tr("currency", dict)} ${index + 1}`}
                value={row.currency}
                maxLength={3}
                disabled={saving}
                onChange={(e) =>
                  change(row.key, { currency: e.target.value.toUpperCase() })
                }
              />
            </div>
            <div>
              <Label htmlFor={`${row.key}-period`}>{tr("period", dict)}</Label>
              <Select
                id={`${row.key}-period`}
                value={row.period}
                disabled={saving}
                onChange={(e) =>
                  change(row.key, { period: e.target.value as PricePeriod })
                }
              >
                {PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {trDynamic(`periods.${period}`, plansDict)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`${row.key}-amount`}>{tr("amount", dict)}</Label>
              <TextInput
                id={`${row.key}-amount`}
                inputMode="numeric"
                value={row.amount}
                disabled={saving}
                onChange={(e) => change(row.key, { amount: e.target.value })}
              />
            </div>
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-medium text-gray-900 dark:text-white">
                {tr("providers", dict)}
              </legend>
              {providers.map((provider) => (
                <label
                  key={provider}
                  className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
                >
                  <Checkbox
                    checked={row.providers.includes(provider)}
                    disabled={saving}
                    onChange={() => toggleProvider(row, provider)}
                  />
                  {provider}
                </label>
              ))}
            </fieldset>
            <Button
              size="xs"
              color="light"
              disabled={saving}
              onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
            >
              <HiTrash className="mr-1 h-3.5 w-3.5" />
              {tr("remove", dict)}
            </Button>
          </div>
        ))}
        <div>
          <Button size="xs" color="light" disabled={saving} onClick={add}>
            <HiPlus className="mr-1 h-3.5 w-3.5" />
            {tr("add", dict)}
          </Button>
        </div>
        {problem && <ErrorText>{problem}</ErrorText>}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
