"use client";

import { useState } from "react";
import { Button, Checkbox, Select, TextInput } from "flowbite-react";
import { HiPlus, HiTrash } from "react-icons/hi";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import CurrencyPicker from "./currency-picker";
import { providerLabel } from "./plan-card";
import { refusalText } from "./products-api";
import {
  digitsOnly,
  pricesProblem,
  toPrices,
  type PriceDraft,
  type PricesDraftProblem,
} from "./products-form";
import type {
  Currency,
  Price,
  PriceInput,
  PricePeriod,
} from "./products.types";
import { ErrorText, Field } from "./products-ui";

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
  readonly currencies: readonly Currency[];
  readonly lang: string;
  readonly onClose: () => void;
  readonly onSave: (
    prices: readonly PriceInput[],
    initialIds: readonly number[]
  ) => Promise<boolean>;
  /** `products.plans` subtree. */
  readonly dict: I18nRecord;
  /** `products.currency` subtree. */
  readonly currencyDict: I18nRecord;
}

/** Replace a plan's active prices. */
export default function PricesModal(props: PricesModalProps) {
  if (!props.offer) return null;
  return <PricesForm key={props.offer.code} {...props} />;
}

function PriceRow({
  row,
  index,
  providers,
  currencies,
  problem,
  saving,
  onChange,
  onRemove,
  dict,
  plansDict,
  currencyDict,
  lang,
}: Readonly<{
  row: PriceDraft;
  index: number;
  providers: readonly string[];
  currencies: readonly Currency[];
  lang: string;
  problem: PricesDraftProblem | null;
  saving: boolean;
  onChange: (patch: Partial<PriceDraft>) => void;
  onRemove: () => void;
  dict: I18nRecord;
  plansDict: I18nRecord;
  currencyDict: I18nRecord;
}>) {
  const wrong = (error: PricesDraftProblem["error"]) =>
    problem?.row === index && problem.error === error;
  const toggleProvider = (provider: string) =>
    onChange({
      providers: row.providers.includes(provider)
        ? row.providers.filter((p) => p !== provider)
        : [...row.providers, provider],
    });

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[8rem_9rem_minmax(0,1fr)]">
        <Field id={`${row.key}-currency`} label={tr("currency", dict)}>
          <CurrencyPicker
            id={`${row.key}-currency`}
            ariaLabel={`${tr("currency", dict)} ${index + 1}`}
            currencies={currencies}
            lang={lang}
            value={row.currency}
            onChange={(currency) => onChange({ currency })}
            placeholder={tr("placeholder", currencyDict)}
            noMatches={tr("noMatches", currencyDict)}
            disabled={saving}
            invalid={wrong("currency")}
          />
        </Field>
        <Field id={`${row.key}-period`} label={tr("period", dict)}>
          <Select
            id={`${row.key}-period`}
            value={row.period}
            disabled={saving}
            onChange={(e) =>
              onChange({ period: e.target.value as PricePeriod })
            }
          >
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {trDynamic(`periods.${period}`, plansDict)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={`${row.key}-amount`}
          label={tr("amount", dict)}
          className="col-span-2 sm:col-span-1"
        >
          <TextInput
            id={`${row.key}-amount`}
            inputMode="numeric"
            value={row.amount}
            disabled={saving}
            color={wrong("amount") ? "failure" : undefined}
            className="tabular-nums"
            onChange={(e) => onChange({ amount: digitsOnly(e.target.value) })}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <legend className="sr-only">{tr("providers", dict)}</legend>
          <span
            aria-hidden
            className={`text-sm ${wrong("providers") ? "text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}
          >
            {tr("providers", dict)}
          </span>
          {providers.map((provider) => (
            <label
              key={provider}
              className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
            >
              <Checkbox
                checked={row.providers.includes(provider)}
                disabled={saving}
                onChange={() => toggleProvider(provider)}
              />
              {providerLabel(provider, plansDict)}
            </label>
          ))}
        </fieldset>
        <Button size="xs" color="light" disabled={saving} onClick={onRemove}>
          <HiTrash className="mr-1 h-3.5 w-3.5" />
          {tr("remove", dict)}
        </Button>
      </div>
    </div>
  );
}

function PricesForm({
  offer,
  prices,
  currencies,
  lang,
  onClose,
  onSave,
  dict: plansDict,
  currencyDict,
}: PricesModalProps) {
  const dict = (plansDict?.editor as I18nRecord) ?? {};
  const [rows, setRows] = useState<PriceDraft[]>(() => draftsOf(prices));
  const [initialIds] = useState(() =>
    prices.filter((price) => price.active).map((price) => price.id)
  );
  const [problem, setProblem] = useState<PricesDraftProblem | null>(null);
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
    const decimals = new Map(currencies.map((c) => [c.code, c.decimals]));
    const result = toPrices(rows, decimals);
    setRefusal(null);
    if (!result.ok) {
      setProblem(pricesProblem(result.error));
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
      size="2xl"
    >
      <div className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <PriceRow
            key={row.key}
            row={row}
            index={index}
            providers={providers}
            currencies={currencies}
            problem={problem}
            saving={saving}
            onChange={(patch) => change(row.key, patch)}
            onRemove={() => setRows(rows.filter((r) => r.key !== row.key))}
            dict={dict}
            plansDict={plansDict}
            currencyDict={currencyDict}
            lang={lang}
          />
        ))}
        <div>
          <Button size="xs" color="light" disabled={saving} onClick={add}>
            <HiPlus className="mr-1 h-3.5 w-3.5" />
            {tr("add", dict)}
          </Button>
        </div>
        {problem && (
          <ErrorText>
            {trDynamic(`errors.${problem.error}`, dict, {
              row: String(problem.row + 1),
            })}
          </ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
