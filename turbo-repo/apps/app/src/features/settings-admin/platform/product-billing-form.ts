import type {
  CreatePromoCodeRequest,
  ManualPlanSource,
  SetPlanRequest,
} from "./product-billing";

/** The discount code form as typed. Dates are `YYYY-MM-DD` or empty. */
export interface PromoCodeDraft {
  readonly code: string;
  readonly offers: readonly string[];
  readonly introPrice: string;
  readonly introMonths: string;
  readonly maxRedemptions: string;
  readonly validFrom: string;
  readonly validUntil: string;
}

export const EMPTY_PROMO_DRAFT: PromoCodeDraft = {
  code: "",
  offers: [],
  introPrice: "",
  introMonths: "",
  maxRedemptions: "",
  validFrom: "",
  validUntil: "",
};

export type PromoDraftError =
  | "code"
  | "offers"
  | "introPrice"
  | "introMonths"
  | "maxRedemptions"
  | "window";

export type FormResult<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** The same pattern as `PromoCodes.CODE`, after upper-casing. */
const CODE = /^[A-Z0-9_-]{3,40}$/;
const WHOLE = /^\d+$/;
/** `maxRedemptions` is a Java `Integer`. */
const MAX_INT = 2_147_483_647;

function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!WHOLE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

/** Start of the UTC day. */
function dayStart(date: string): string | null {
  return date ? `${date}T00:00:00Z` : null;
}

/** End of the UTC day. */
function dayEnd(date: string): string | null {
  return date ? `${date}T23:59:59Z` : null;
}

function invalid<T>(error: PromoDraftError): FormResult<T, PromoDraftError> {
  return { ok: false, error };
}

/** The create request, or the first field the backend would refuse. */
export function toPromoCodeRequest(
  draft: PromoCodeDraft
): FormResult<CreatePromoCodeRequest, PromoDraftError> {
  const code = draft.code.trim().toUpperCase();
  if (!CODE.test(code)) return invalid("code");
  if (draft.offers.length === 0) return invalid("offers");
  const introPrice = wholeNumber(draft.introPrice);
  if (introPrice === null || introPrice <= 0) return invalid("introPrice");
  const introMonths = wholeNumber(draft.introMonths);
  if (introMonths === null || introMonths < 1 || introMonths > 24) {
    return invalid("introMonths");
  }
  const maxText = draft.maxRedemptions.trim();
  const maxRedemptions = maxText ? wholeNumber(maxText) : null;
  if (
    maxText &&
    (maxRedemptions === null || maxRedemptions < 1 || maxRedemptions > MAX_INT)
  ) {
    return invalid("maxRedemptions");
  }
  const validFrom = dayStart(draft.validFrom);
  const validUntil = dayEnd(draft.validUntil);
  if (validFrom && validUntil && validUntil <= validFrom) {
    return invalid("window");
  }
  return {
    ok: true,
    value: {
      code,
      offers: draft.offers,
      introPrice,
      introMonths,
      maxRedemptions,
      validFrom,
      validUntil,
    },
  };
}

/** The manual plan form as typed. `validUntil` is `YYYY-MM-DD` or empty for no end. */
export interface PlanDraft {
  readonly offer: string;
  readonly source: ManualPlanSource;
  readonly validUntil: string;
}

export type PlanDraftError = "offer" | "validUntil";

/** The plan request, or the field the backend would refuse. `today` is `YYYY-MM-DD` (UTC). */
export function toSetPlanRequest(
  draft: PlanDraft,
  today: string
): FormResult<SetPlanRequest, PlanDraftError> {
  if (!draft.offer) return { ok: false, error: "offer" };
  if (draft.validUntil && draft.validUntil < today) {
    return { ok: false, error: "validUntil" };
  }
  return {
    ok: true,
    value: {
      offer: draft.offer,
      source: draft.source,
      validUntil: dayEnd(draft.validUntil),
    },
  };
}

/** `YYYY-MM-DD` of an instant in UTC, for date inputs. */
export function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
