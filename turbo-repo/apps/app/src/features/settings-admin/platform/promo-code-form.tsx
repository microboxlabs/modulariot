"use client";

import { useState } from "react";
import { Button, Checkbox, Label, Spinner, TextInput } from "flowbite-react";
import { toast } from "sonner";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  EMPTY_PROMO_DRAFT,
  toPromoCodeRequest,
  type PromoCodeDraft,
  type PromoDraftError,
} from "./product-billing-form";
import {
  refusalText,
  type CreatePromoCodeRequest,
  type ProductOffer,
} from "./product-billing";

interface PromoCodeFormProps {
  readonly offers: readonly ProductOffer[];
  readonly offersLoading: boolean;
  readonly offersFailed: boolean;
  readonly onCreate: (request: CreatePromoCodeRequest) => Promise<unknown>;
  readonly dict: I18nRecord;
}

type TextField = Exclude<keyof PromoCodeDraft, "offers">;

const TEXT_FIELDS: readonly {
  field: TextField;
  type: "text" | "date";
  inputMode?: "numeric";
}[] = [
  { field: "code", type: "text" },
  { field: "introPrice", type: "text", inputMode: "numeric" },
  { field: "introMonths", type: "text", inputMode: "numeric" },
  { field: "maxRedemptions", type: "text", inputMode: "numeric" },
  { field: "validFrom", type: "date" },
  { field: "validUntil", type: "date" },
];

/** Creates a discount code. Only offers sold online can carry one. */
export default function PromoCodeForm({
  offers,
  offersLoading,
  offersFailed,
  onCreate,
  dict,
}: PromoCodeFormProps) {
  const [draft, setDraft] = useState<PromoCodeDraft>(EMPTY_PROMO_DRAFT);
  const [problem, setProblem] = useState<PromoDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const purchasable = offers.filter((o) => o.purchasable);

  const toggleOffer = (code: string) => {
    const selected = draft.offers.includes(code)
      ? draft.offers.filter((c) => c !== code)
      : [...draft.offers, code];
    setDraft({ ...draft, offers: selected });
  };

  const submit = async () => {
    const result = toPromoCodeRequest(draft);
    setRefusal(null);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setIsSaving(true);
    try {
      await onCreate(result.value);
      setDraft(EMPTY_PROMO_DRAFT);
      toast.success(tr("created", dict, { code: result.value.code }));
    } catch (err) {
      setRefusal(refusalText(err, tr("createError", dict)));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
        {tr("createTitle", dict)}
      </h3>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        {TEXT_FIELDS.map(({ field, type, inputMode }) => (
          <div key={field}>
            <Label htmlFor={`promo-${field}`}>
              {trDynamic(`fields.${field}`, dict)}
            </Label>
            <TextInput
              id={`promo-${field}`}
              type={type}
              inputMode={inputMode}
              value={draft[field]}
              disabled={isSaving}
              onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
            />
          </div>
        ))}
      </div>
      <fieldset className="mt-3" disabled={isSaving} aria-busy={offersLoading}>
        <legend className="text-sm font-medium text-gray-900 dark:text-white">
          {tr("fields.offers", dict)}
        </legend>
        {offersLoading && <Spinner size="sm" className="mt-1" />}
        {offersFailed && (
          <p className="mt-1 text-sm text-red-600 dark:text-red-400">
            {tr("offersLoadError", dict)}
          </p>
        )}
        {!offersLoading && !offersFailed && purchasable.length === 0 && (
          <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
            {tr("noOffers", dict)}
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-4">
          {purchasable.map((offer) => (
            <div key={offer.code} className="flex items-center gap-2">
              <Checkbox
                id={`promo-offer-${offer.code}`}
                checked={draft.offers.includes(offer.code)}
                onChange={() => toggleOffer(offer.code)}
              />
              <Label htmlFor={`promo-offer-${offer.code}`}>
                {offer.name} ({offer.code})
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        {tr("datesHelp", dict)}
      </p>
      {problem && (
        <p className="mt-3 text-sm text-red-600 dark:text-red-400">
          {trDynamic(`errors.${problem}`, dict)}
        </p>
      )}
      {refusal && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {refusal}
        </p>
      )}
      <div className="mt-4 flex justify-end">
        <Button
          size="sm"
          color="blue"
          disabled={isSaving || offersLoading}
          onClick={() => void submit()}
        >
          {isSaving ? tr("creating", dict) : tr("create", dict)}
        </Button>
      </div>
    </div>
  );
}
