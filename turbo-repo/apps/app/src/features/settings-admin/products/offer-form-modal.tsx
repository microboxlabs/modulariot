"use client";

import { useState } from "react";
import { Checkbox, Textarea, TextInput, ToggleSwitch } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText } from "./products-api";
import {
  MAX_OFFER_DESCRIPTION,
  offerDescriptionLength,
  toCreateOffer,
  toUpdateOffer,
  type LimitDraft,
  type OfferDraft,
  type OfferDraftError,
} from "./products-form";
import CurrencyPicker from "./currency-picker";
import type {
  CreateOfferRequest,
  Currency,
  FeatureDefinition,
  LimitDefinition,
  Offer,
  UpdateOfferRequest,
} from "./products.types";
import { ErrorText, Field } from "./products-ui";

export function offerDraftOf(
  offer: Offer | null,
  limits: readonly LimitDefinition[],
  features: readonly FeatureDefinition[],
  nextOrder: number
): OfferDraft {
  const limitDrafts: Record<string, LimitDraft> = {};
  for (const definition of limits) {
    const value = offer?.limits[definition.key];
    limitDrafts[definition.key] =
      value === null || value === undefined
        ? { unlimited: offer !== null, value: "" }
        : { unlimited: false, value: String(value) };
  }
  const featureDrafts: Record<string, boolean> = {};
  for (const definition of features) {
    featureDrafts[definition.key] = offer?.features[definition.key] === true;
  }
  return {
    code: offer?.code ?? "",
    name: offer?.name ?? "",
    description: offer?.description ?? "",
    currency: offer?.currency ?? "CLP",
    monthlyPrice: offer?.monthlyPrice == null ? "" : String(offer.monthlyPrice),
    annualPrice: offer?.annualPrice == null ? "" : String(offer.annualPrice),
    sortOrder: String(offer?.sortOrder ?? nextOrder),
    visible: offer?.visible ?? true,
    purchasable: offer?.purchasable ?? true,
    limits: limitDrafts,
    features: featureDrafts,
  };
}

interface OfferFormModalProps {
  readonly show: boolean;
  /** The plan being edited; null creates one. */
  readonly editing: Offer | null;
  readonly limitDefinitions: readonly LimitDefinition[];
  readonly featureDefinitions: readonly FeatureDefinition[];
  readonly nextOrder: number;
  readonly currencies: readonly Currency[];
  readonly lang: string;
  readonly onClose: () => void;
  readonly onCreate: (request: CreateOfferRequest) => Promise<Offer>;
  readonly onUpdate: (
    code: string,
    request: UpdateOfferRequest
  ) => Promise<Offer>;
  /** `products.plans` subtree. */
  readonly dict: I18nRecord;
  /** `products.currency` subtree. */
  readonly currencyDict: I18nRecord;
}

/** Create a plan or change its name, order, visibility, limits and features. */
export default function OfferFormModal({
  show,
  ...props
}: OfferFormModalProps) {
  if (!show) return null;
  return <OfferForm key={props.editing?.code ?? "new"} {...props} />;
}

function LimitRow({
  definition,
  draft,
  invalid,
  disabled,
  onChange,
  dict,
}: Readonly<{
  definition: LimitDefinition;
  draft: LimitDraft;
  invalid: boolean;
  disabled: boolean;
  onChange: (draft: LimitDraft) => void;
  dict: I18nRecord;
}>) {
  const id = `limit-${definition.key}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
      <label
        htmlFor={id}
        className="min-w-0 truncate text-sm text-gray-900 dark:text-white"
      >
        {definition.name}
        {definition.unit && (
          <span className="ml-1 text-gray-500 dark:text-gray-400">
            ({definition.unit})
          </span>
        )}
      </label>
      <TextInput
        id={id}
        sizing="sm"
        inputMode="numeric"
        value={draft.unlimited ? "" : draft.value}
        placeholder={draft.unlimited ? "∞" : undefined}
        disabled={disabled || draft.unlimited}
        color={invalid ? "failure" : undefined}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange({ ...draft, value: e.target.value })}
        className="tabular-nums"
      />
      <label className="col-span-2 flex items-center gap-2 text-sm text-gray-700 sm:col-span-1 dark:text-gray-300">
        <Checkbox
          checked={draft.unlimited}
          disabled={disabled}
          onChange={(e) => onChange({ ...draft, unlimited: e.target.checked })}
        />
        {tr("form.unlimited", dict)}
      </label>
    </div>
  );
}

function PriceInput({
  id,
  label,
  value,
  invalid,
  disabled,
  onChange,
}: Readonly<{
  id: string;
  label: string;
  value: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}>) {
  return (
    <Field id={id} label={label}>
      <TextInput
        id={id}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        color={invalid ? "failure" : undefined}
        aria-invalid={invalid || undefined}
        className="tabular-nums"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function OfferForm({
  editing,
  limitDefinitions,
  featureDefinitions,
  nextOrder,
  currencies,
  lang,
  onClose,
  onCreate,
  onUpdate,
  dict,
  currencyDict,
}: Omit<OfferFormModalProps, "show">) {
  const [draft, setDraft] = useState<OfferDraft>(() =>
    offerDraftOf(editing, limitDefinitions, featureDefinitions, nextOrder)
  );
  const [problem, setProblem] = useState<OfferDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const limitKeys = limitDefinitions.map((definition) => definition.key);
  const featureKeys = featureDefinitions.map((definition) => definition.key);
  const errorFor = (
    field:
      | "code"
      | "name"
      | "description"
      | "sortOrder"
      | "currency"
      | "monthlyPrice"
      | "annualPrice"
  ) => (problem === field ? trDynamic(`form.errors.${field}`, dict) : null);
  const noDefinitions =
    limitDefinitions.length === 0 && featureDefinitions.length === 0;

  const submit = async () => {
    setRefusal(null);
    const result = editing
      ? toUpdateOffer(draft, limitKeys, featureKeys)
      : toCreateOffer(
          draft,
          limitKeys,
          featureKeys,
          new Map(currencies.map((c) => [c.code, c.decimals]))
        );
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const saved = editing
        ? await onUpdate(editing.code, result.value)
        : await onCreate(result.value as CreateOfferRequest);
      toast.success(
        editing
          ? tr("form.saved", dict, { name: saved.name })
          : tr("form.created", dict, { name: saved.name })
      );
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("form.saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={
        editing
          ? tr("form.editTitle", dict, { name: editing.name })
          : tr("form.createTitle", dict)
      }
      submitLabel={editing ? tr("form.save", dict) : tr("form.create", dict)}
      cancelLabel={tr("form.cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="2xl"
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field
            id="offer-name"
            label={tr("form.name", dict)}
            error={errorFor("name")}
          >
            <TextInput
              id="offer-name"
              value={draft.name}
              maxLength={80}
              disabled={saving}
              color={problem === "name" ? "failure" : undefined}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          {editing ? (
            <Field id="offer-code" label={tr("form.code", dict)}>
              <TextInput
                id="offer-code"
                value={editing.code}
                disabled
                className="font-mono"
              />
            </Field>
          ) : (
            <Field
              id="offer-code"
              label={tr("form.code", dict)}
              help={tr("form.codeHelp", dict)}
              error={errorFor("code")}
            >
              <TextInput
                id="offer-code"
                value={draft.code}
                disabled={saving}
                className="font-mono"
                color={problem === "code" ? "failure" : undefined}
                onChange={(e) =>
                  setDraft({ ...draft, code: e.target.value.toUpperCase() })
                }
              />
            </Field>
          )}
        </div>
        <Field
          id="offer-description"
          label={tr("form.description", dict)}
          error={errorFor("description")}
          help={
            <span className="flex justify-between gap-3">
              <span>{tr("form.descriptionHelp", dict)}</span>
              <span className="shrink-0 tabular-nums">
                {offerDescriptionLength(draft.description.trim())}/
                {MAX_OFFER_DESCRIPTION}
              </span>
            </span>
          }
        >
          <Textarea
            id="offer-description"
            rows={2}
            value={draft.description}
            disabled={saving}
            color={problem === "description" ? "failure" : undefined}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
        </Field>
        {editing ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600 dark:bg-gray-700/50 dark:text-gray-300">
            {tr("form.pricesElsewhere", dict, { currency: editing.currency })}
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)]">
              <Field
                id="offer-currency"
                label={tr("form.currency", dict)}
                error={errorFor("currency")}
                className="col-span-2 sm:col-span-1"
              >
                <CurrencyPicker
                  id="offer-currency"
                  currencies={currencies}
                  lang={lang}
                  value={draft.currency}
                  onChange={(currency) => setDraft({ ...draft, currency })}
                  placeholder={tr("placeholder", currencyDict)}
                  noMatches={tr("noMatches", currencyDict)}
                  disabled={saving}
                  invalid={problem === "currency"}
                />
              </Field>
              <PriceInput
                id="offer-monthly"
                label={tr("form.monthlyPrice", dict)}
                value={draft.monthlyPrice}
                invalid={problem === "monthlyPrice"}
                disabled={saving}
                onChange={(monthlyPrice) =>
                  setDraft({ ...draft, monthlyPrice })
                }
              />
              <PriceInput
                id="offer-annual"
                label={tr("form.annualPrice", dict)}
                value={draft.annualPrice}
                invalid={problem === "annualPrice"}
                disabled={saving}
                onChange={(annualPrice) => setDraft({ ...draft, annualPrice })}
              />
            </div>
            {problem === "monthlyPrice" || problem === "annualPrice" ? (
              <ErrorText>{trDynamic(`form.errors.${problem}`, dict)}</ErrorText>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {tr("form.pricesHelp", dict)} {tr("form.currencyHelp", dict)}
              </p>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <Field
            id="offer-order"
            label={tr("form.order", dict)}
            error={errorFor("sortOrder")}
          >
            <TextInput
              id="offer-order"
              inputMode="numeric"
              value={draft.sortOrder}
              disabled={saving}
              color={problem === "sortOrder" ? "failure" : undefined}
              onChange={(e) =>
                setDraft({ ...draft, sortOrder: e.target.value })
              }
            />
          </Field>
          <div className="flex flex-col gap-3 sm:pt-8">
            <ToggleSwitch
              checked={draft.visible}
              disabled={saving}
              sizing="sm"
              label={tr("form.visible", dict)}
              onChange={(visible) => setDraft({ ...draft, visible })}
            />
            <ToggleSwitch
              checked={draft.purchasable}
              disabled={saving}
              sizing="sm"
              label={tr("form.purchasable", dict)}
              onChange={(purchasable) => setDraft({ ...draft, purchasable })}
            />
          </div>
        </div>
        <p className="-mt-3 text-xs text-gray-500 dark:text-gray-400">
          {tr("form.orderHelp", dict)}
        </p>

        {noDefinitions && (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600 dark:bg-gray-700/50 dark:text-gray-300">
            {tr("form.noDefinitions", dict)}
          </p>
        )}

        {limitDefinitions.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold text-gray-900 dark:text-white">
              {tr("form.limits", dict)}
            </legend>
            <div className="mt-1 divide-y divide-gray-100 dark:divide-gray-700">
              {limitDefinitions.map((definition) => (
                <LimitRow
                  key={definition.key}
                  definition={definition}
                  draft={
                    draft.limits[definition.key] ?? {
                      unlimited: true,
                      value: "",
                    }
                  }
                  invalid={problem === `limit:${definition.key}`}
                  disabled={saving}
                  onChange={(limit) =>
                    setDraft({
                      ...draft,
                      limits: { ...draft.limits, [definition.key]: limit },
                    })
                  }
                  dict={dict}
                />
              ))}
            </div>
            {problem?.startsWith("limit:") && (
              <ErrorText>{tr("form.errors.limit", dict)}</ErrorText>
            )}
          </fieldset>
        )}

        {featureDefinitions.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold text-gray-900 dark:text-white">
              {tr("form.features", dict)}
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {featureDefinitions.map((definition) => (
                <ToggleSwitch
                  key={definition.key}
                  checked={draft.features[definition.key] ?? false}
                  disabled={saving}
                  sizing="sm"
                  label={definition.name}
                  onChange={(included) =>
                    setDraft({
                      ...draft,
                      features: {
                        ...draft.features,
                        [definition.key]: included,
                      },
                    })
                  }
                />
              ))}
            </div>
          </fieldset>
        )}

        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
