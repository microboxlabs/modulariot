"use client";

import { useState } from "react";
import { Checkbox, Select, TextInput } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import CurrencyPicker from "./currency-picker";
import { refusalText, useCurrencies } from "./products-api";
import {
  digitsOnly,
  EMPTY_COUPON_DRAFT,
  hasCurrency,
  toCreateCoupon,
  toUpdateCoupon,
  utcDate,
  type CouponDraft,
  type CouponDraftError,
} from "./products-form";
import {
  COUPON_TYPES,
  type Coupon,
  type CouponType,
  type CreateCouponRequest,
  type Offer,
  type UpdateCouponRequest,
} from "./products.types";
import { ErrorText, Field, Loading, PlanLabel } from "./products-ui";

function draftOf(coupon: Coupon | null): CouponDraft {
  if (!coupon) return EMPTY_COUPON_DRAFT;
  return {
    name: coupon.name,
    type: coupon.type,
    value: coupon.value === null ? "" : String(coupon.value),
    currency: coupon.currency ?? "",
    months: String(coupon.months),
    offers: coupon.offers,
    validFrom: utcDate(coupon.validFrom),
    validUntil: utcDate(coupon.validUntil),
    maxRedemptions:
      coupon.maxRedemptions === null ? "" : String(coupon.maxRedemptions),
  };
}

interface CouponFormModalProps {
  readonly show: boolean;
  /** The coupon being edited; null creates one. */
  readonly editing: Coupon | null;
  readonly offers: readonly Offer[];
  readonly offersLoading: boolean;
  readonly offersError: string | null;
  readonly onClose: () => void;
  readonly onCreate: (request: CreateCouponRequest) => Promise<Coupon>;
  readonly onUpdate: (
    id: number,
    request: UpdateCouponRequest
  ) => Promise<Coupon>;
  /** `products.coupons` subtree. */
  readonly dict: I18nRecord;
  /** `products.currency` subtree. */
  readonly currencyDict: I18nRecord;
  readonly lang: string;
}

/** Plans a coupon can name: current ones, plus any it already names. */
export function couponOffers(
  offers: readonly Offer[],
  selected: readonly string[]
): Offer[] {
  return offers.filter(
    (offer) => !offer.archived || selected.includes(offer.code)
  );
}

/** Create a coupon, or change its name, plans, window and cap. */
export default function CouponFormModal(props: CouponFormModalProps) {
  if (!props.show) return null;
  return <CouponForm key={props.editing?.id ?? "new"} {...props} />;
}

function CouponForm({
  editing,
  offers,
  offersLoading,
  offersError,
  onClose,
  onCreate,
  onUpdate,
  dict: couponsDict,
  currencyDict,
  lang,
}: CouponFormModalProps) {
  const dict = (couponsDict?.form as I18nRecord) ?? {};
  const [draft, setDraft] = useState<CouponDraft>(() => draftOf(editing));
  const [initialOffers] = useState(() => draft.offers);
  const choices = couponOffers(offers, initialOffers);
  const { currencies, error: currenciesError } = useCurrencies();
  const [problem, setProblem] = useState<CouponDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fixed = editing !== null || saving;

  const toggleOffer = (code: string) =>
    setDraft({
      ...draft,
      offers: draft.offers.includes(code)
        ? draft.offers.filter((offer) => offer !== code)
        : [...draft.offers, code],
    });

  const changeType = (type: CouponType) => {
    const allowed = offers.filter(
      (offer) => type === "COURTESY" || offer.purchasable
    );
    setDraft({
      ...draft,
      type,
      offers: draft.offers.filter((code) =>
        allowed.some((offer) => offer.code === code)
      ),
    });
  };

  const submit = async () => {
    if (offersLoading || offersError) return;
    setRefusal(null);
    const result = editing
      ? toUpdateCoupon(draft, editing)
      : toCreateCoupon(
          draft,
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
        ? await onUpdate(editing.id, result.value)
        : await onCreate(result.value as CreateCouponRequest);
      const params = { name: saved.name };
      toast.success(
        editing ? tr("saved", dict, params) : tr("created", dict, params)
      );
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  const valueLabel =
    draft.type === "PERCENT_OFF" ? tr("percent", dict) : tr("value", dict);
  const errorFor = (field: CouponDraftError) =>
    problem === field ? trDynamic(`errors.${field}`, dict) : null;

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={
        editing
          ? tr("editTitle", dict, { name: editing.name })
          : tr("createTitle", dict)
      }
      submitLabel={editing ? tr("save", dict) : tr("create", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      submitDisabled={offersLoading || offersError !== null}
      onSubmit={() => void submit()}
      size="3xl"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <Field
            id="coupon-name"
            label={tr("name", dict)}
            error={errorFor("name")}
          >
            <TextInput
              id="coupon-name"
              value={draft.name}
              maxLength={80}
              disabled={saving}
              color={problem === "name" ? "failure" : undefined}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field
            id="coupon-type"
            label={tr("type", dict)}
            help={trDynamic(`typeHelp.${draft.type}`, dict)}
          >
            <Select
              id="coupon-type"
              value={draft.type}
              disabled={fixed}
              onChange={(e) => changeType(e.target.value as CouponType)}
            >
              {COUPON_TYPES.map((type) => (
                <option key={type} value={type}>
                  {trDynamic(`types.${type}`, couponsDict)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 items-start gap-4 md:grid-cols-3">
          {draft.type !== "COURTESY" && (
            <Field
              id="coupon-value"
              label={valueLabel}
              help={
                draft.type === "PERCENT_OFF"
                  ? tr("percentHelp", dict)
                  : undefined
              }
              error={errorFor("value")}
            >
              <TextInput
                id="coupon-value"
                inputMode="numeric"
                value={draft.value}
                disabled={fixed}
                color={problem === "value" ? "failure" : undefined}
                className="tabular-nums"
                onChange={(e) =>
                  setDraft({ ...draft, value: digitsOnly(e.target.value) })
                }
              />
            </Field>
          )}
          {hasCurrency(draft.type) && (
            <Field
              id="coupon-currency"
              label={tr("currency", dict)}
              error={
                errorFor("currency") ??
                (currenciesError ? tr("loadError", currencyDict) : null)
              }
            >
              <CurrencyPicker
                id="coupon-currency"
                currencies={currencies}
                lang={lang}
                value={draft.currency}
                onChange={(currency) => setDraft({ ...draft, currency })}
                placeholder={tr("placeholder", currencyDict)}
                noMatches={tr("noMatches", currencyDict)}
                disabled={fixed}
                invalid={problem === "currency"}
              />
            </Field>
          )}
          <Field
            id="coupon-months"
            label={tr("months", dict)}
            help={tr("monthsHelp", dict)}
            error={errorFor("months")}
          >
            <TextInput
              id="coupon-months"
              type="number"
              min={1}
              max={36}
              step={1}
              inputMode="numeric"
              value={draft.months}
              disabled={fixed}
              color={problem === "months" ? "failure" : undefined}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  months: digitsOnly(e.target.value).slice(0, 2),
                })
              }
            />
          </Field>
        </div>
        {editing && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {tr("fixedHelp", dict)}
          </p>
        )}
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-gray-900 dark:text-white">
            {tr("offers", dict)}
          </legend>
          {offersLoading && <Loading />}
          {offersError && <ErrorText>{offersError}</ErrorText>}
          {!offersLoading && !offersError && choices.length === 0 && (
            <p className="text-sm text-gray-500">{tr("noOffers", dict)}</p>
          )}
          <div className="flex flex-wrap gap-4">
            {choices.map((offer) => (
              <label
                key={offer.code}
                className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
              >
                <Checkbox
                  checked={draft.offers.includes(offer.code)}
                  disabled={
                    saving ||
                    (draft.type !== "COURTESY" &&
                      !offer.purchasable &&
                      !draft.offers.includes(offer.code))
                  }
                  onChange={() => toggleOffer(offer.code)}
                />
                <PlanLabel name={offer.name} code={offer.code} />
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 items-start gap-4 md:grid-cols-3">
          <Field id="coupon-from" label={tr("validFrom", dict)}>
            <TextInput
              id="coupon-from"
              type="date"
              value={draft.validFrom}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, validFrom: e.target.value })
              }
            />
          </Field>
          <Field
            id="coupon-until"
            label={tr("validUntil", dict)}
            error={errorFor("window")}
          >
            <TextInput
              id="coupon-until"
              type="date"
              value={draft.validUntil}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, validUntil: e.target.value })
              }
            />
          </Field>
          <Field
            id="coupon-max"
            label={tr("maxRedemptions", dict)}
            help={tr("maxRedemptionsHelp", dict)}
            error={errorFor("maxRedemptions")}
            className="col-span-2 md:col-span-1"
          >
            <TextInput
              id="coupon-max"
              inputMode="numeric"
              value={draft.maxRedemptions}
              disabled={saving}
              color={problem === "maxRedemptions" ? "failure" : undefined}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxRedemptions: digitsOnly(e.target.value),
                })
              }
            />
          </Field>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {tr("datesHelp", dict)}
        </p>
        {problem === "offers" && (
          <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
