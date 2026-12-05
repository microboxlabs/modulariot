"use client";

import { useState } from "react";
import { Checkbox, Label, Select, TextInput } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText } from "./products-api";
import {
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
import { ErrorText, Loading } from "./products-ui";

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
}: CouponFormModalProps) {
  const dict = (couponsDict?.form as I18nRecord) ?? {};
  const [draft, setDraft] = useState<CouponDraft>(() => draftOf(editing));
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
      : toCreateCoupon(draft);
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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="coupon-name">{tr("name", dict)}</Label>
            <TextInput
              id="coupon-name"
              value={draft.name}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="coupon-type">{tr("type", dict)}</Label>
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
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {trDynamic(`typeHelp.${draft.type}`, dict)}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {draft.type !== "COURTESY" && (
            <div>
              <Label htmlFor="coupon-value">{valueLabel}</Label>
              <TextInput
                id="coupon-value"
                inputMode="numeric"
                value={draft.value}
                disabled={fixed}
                onChange={(e) => setDraft({ ...draft, value: e.target.value })}
              />
            </div>
          )}
          {hasCurrency(draft.type) && (
            <div>
              <Label htmlFor="coupon-currency">{tr("currency", dict)}</Label>
              <TextInput
                id="coupon-currency"
                maxLength={3}
                value={draft.currency}
                disabled={fixed}
                onChange={(e) =>
                  setDraft({ ...draft, currency: e.target.value.toUpperCase() })
                }
              />
            </div>
          )}
          <div>
            <Label htmlFor="coupon-months">{tr("months", dict)}</Label>
            <TextInput
              id="coupon-months"
              inputMode="numeric"
              value={draft.months}
              disabled={fixed}
              onChange={(e) => setDraft({ ...draft, months: e.target.value })}
            />
          </div>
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
          {!offersLoading && !offersError && offers.length === 0 && (
            <p className="text-sm text-gray-500">{tr("noOffers", dict)}</p>
          )}
          <div className="flex flex-wrap gap-4">
            {offers.map((offer) => (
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
                {offer.name} ({offer.code})
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <Label htmlFor="coupon-from">{tr("validFrom", dict)}</Label>
            <TextInput
              id="coupon-from"
              type="date"
              value={draft.validFrom}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, validFrom: e.target.value })
              }
            />
          </div>
          <div>
            <Label htmlFor="coupon-until">{tr("validUntil", dict)}</Label>
            <TextInput
              id="coupon-until"
              type="date"
              value={draft.validUntil}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, validUntil: e.target.value })
              }
            />
          </div>
          <div>
            <Label htmlFor="coupon-max">{tr("maxRedemptions", dict)}</Label>
            <TextInput
              id="coupon-max"
              inputMode="numeric"
              value={draft.maxRedemptions}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, maxRedemptions: e.target.value })
              }
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {tr("datesHelp", dict)}
        </p>
        {problem && (
          <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
