import type {
  BatchRequest,
  CouponType,
  CreateCodeRequest,
  CreateCouponRequest,
  CreateProductRequest,
  ManualPlanSource,
  PriceInput,
  PricePeriod,
  ProductStatus,
  SetPlanRequest,
  UpdateCouponRequest,
  UpdateProductRequest,
} from "./products.types";

export type FormResult<T, E extends string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

const PRODUCT_CODE = /^[a-z][a-z0-9-]{1,31}$/;
const PROMO_CODE = /^[A-Z0-9_-]{3,40}$/;
const PREFIX = /^[A-Z0-9]{1,20}$/;
const CURRENCY = /^[A-Z]{3}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WHOLE = /^\d+$/;
const MAX_NAME = 80;
const MAX_DESCRIPTION = 500;
const MAX_MONTHS = 36;
const MAX_BATCH = 500;
const MAX_REASON = 500;
const MAX_INT = 2_147_483_647;

function fail<E extends string>(error: E): { ok: false; error: E } {
  return { ok: false, error };
}

function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!WHOLE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function inRange(text: string, min: number, max: number): number | null {
  const value = wholeNumber(text);
  return value !== null && value >= min && value <= max ? value : null;
}

/** An empty field is "no cap" (null); anything else must be 1 to 2^31-1. Undefined means invalid. */
function optionalCap(text: string): number | null | undefined {
  if (!text.trim()) return null;
  return inRange(text, 1, MAX_INT) ?? undefined;
}

function textOrNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed ? trimmed : null;
}

/** Start of the UTC day of a `YYYY-MM-DD` input. */
export function dayStart(date: string): string | null {
  return date ? `${date}T00:00:00Z` : null;
}

/** End of the UTC day of a `YYYY-MM-DD` input. */
export function dayEnd(date: string): string | null {
  return date ? `${date}T23:59:59Z` : null;
}

/** `YYYY-MM-DD` of an instant in UTC, for date inputs. */
export function utcDate(date: Date | string | null): string {
  if (date === null) return "";
  return new Date(date).toISOString().slice(0, 10);
}

export interface ProductDraft {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly status: ProductStatus;
}

export type ProductDraftError = "code" | "name" | "description";

function productFields(
  draft: ProductDraft
): FormResult<{ name: string; description: string | null }, ProductDraftError> {
  const name = draft.name.trim();
  if (!name || name.length > MAX_NAME) return fail("name");
  if (draft.description.trim().length > MAX_DESCRIPTION) {
    return fail("description");
  }
  return {
    ok: true,
    value: { name, description: textOrNull(draft.description) },
  };
}

export function toCreateProduct(
  draft: ProductDraft
): FormResult<CreateProductRequest, ProductDraftError> {
  const code = draft.code.trim();
  if (!PRODUCT_CODE.test(code)) return fail("code");
  const fields = productFields(draft);
  if (!fields.ok) return fields;
  return { ok: true, value: { code, ...fields.value } };
}

export function toUpdateProduct(
  draft: ProductDraft
): FormResult<UpdateProductRequest, ProductDraftError> {
  const fields = productFields(draft);
  if (!fields.ok) return fields;
  return { ok: true, value: { ...fields.value, status: draft.status } };
}

export interface CouponDraft {
  readonly name: string;
  readonly type: CouponType;
  readonly value: string;
  readonly currency: string;
  readonly months: string;
  readonly offers: readonly string[];
  readonly validFrom: string;
  readonly validUntil: string;
  readonly maxRedemptions: string;
}

export const EMPTY_COUPON_DRAFT: CouponDraft = {
  name: "",
  type: "INTRO_PRICE",
  value: "",
  currency: "CLP",
  months: "",
  offers: [],
  validFrom: "",
  validUntil: "",
  maxRedemptions: "",
};

export type CouponDraftError =
  | "name"
  | "value"
  | "currency"
  | "months"
  | "offers"
  | "maxRedemptions"
  | "window";

/** Whether a coupon of `type` carries an amount in a currency. */
export function hasCurrency(type: CouponType): boolean {
  return type === "INTRO_PRICE" || type === "AMOUNT_OFF";
}

function couponValue(
  type: CouponType,
  text: string
): number | null | undefined {
  if (type === "COURTESY") return null;
  if (type === "PERCENT_OFF") return inRange(text, 1, 99) ?? undefined;
  return inRange(text, 1, Number.MAX_SAFE_INTEGER) ?? undefined;
}

function couponWindow(
  draft: CouponDraft,
  original?: Pick<UpdateCouponRequest, "validFrom" | "validUntil">
): FormResult<UpdateCouponRequest, CouponDraftError> {
  const name = draft.name.trim();
  if (!name || name.length > MAX_NAME) return fail("name");
  if (draft.offers.length === 0) return fail("offers");
  const maxRedemptions = optionalCap(draft.maxRedemptions);
  if (maxRedemptions === undefined) return fail("maxRedemptions");
  if (
    draft.validFrom &&
    draft.validUntil &&
    draft.validUntil < draft.validFrom
  ) {
    return fail("window");
  }
  return {
    ok: true,
    value: {
      name,
      offers: draft.offers,
      validFrom:
        original && draft.validFrom === utcDate(original.validFrom)
          ? original.validFrom
          : dayStart(draft.validFrom),
      validUntil:
        original && draft.validUntil === utcDate(original.validUntil)
          ? original.validUntil
          : dayEnd(draft.validUntil),
      maxRedemptions,
    },
  };
}

export function toCreateCoupon(
  draft: CouponDraft
): FormResult<CreateCouponRequest, CouponDraftError> {
  const base = couponWindow(draft);
  if (!base.ok) return base;
  const value = couponValue(draft.type, draft.value);
  if (value === undefined) return fail("value");
  const currency = hasCurrency(draft.type)
    ? draft.currency.trim().toUpperCase()
    : null;
  if (currency !== null && !CURRENCY.test(currency)) return fail("currency");
  const months = inRange(draft.months, 1, MAX_MONTHS);
  if (months === null) return fail("months");
  return {
    ok: true,
    value: { ...base.value, type: draft.type, value, currency, months },
  };
}

export function toUpdateCoupon(
  draft: CouponDraft,
  original?: Pick<UpdateCouponRequest, "validFrom" | "validUntil">
): FormResult<UpdateCouponRequest, CouponDraftError> {
  return couponWindow(draft, original);
}

export interface CodeDraft {
  /** Empty generates one. */
  readonly code: string;
  readonly maxRedemptions: string;
  readonly restriction: "none" | "organization" | "email";
  readonly organization: string;
  readonly email: string;
  readonly expiresAt: string;
}

export const EMPTY_CODE_DRAFT: CodeDraft = {
  code: "",
  maxRedemptions: "",
  restriction: "none",
  organization: "",
  email: "",
  expiresAt: "",
};

export type CodeDraftError =
  | "code"
  | "maxRedemptions"
  | "organization"
  | "email"
  | "expiresAt";

export function toCreateCode(
  coupon: number,
  draft: CodeDraft,
  today: string
): FormResult<CreateCodeRequest, CodeDraftError> {
  const code = draft.code.trim().toUpperCase();
  if (code && !PROMO_CODE.test(code)) return fail("code");
  const maxRedemptions = optionalCap(draft.maxRedemptions);
  if (maxRedemptions === undefined) return fail("maxRedemptions");
  const organization =
    draft.restriction === "organization" ? draft.organization.trim() : null;
  if (organization === "") return fail("organization");
  const email =
    draft.restriction === "email" ? draft.email.trim().toLowerCase() : null;
  if (email !== null && !EMAIL.test(email)) return fail("email");
  if (draft.expiresAt && draft.expiresAt < today) return fail("expiresAt");
  return {
    ok: true,
    value: {
      coupon,
      code: code || null,
      maxRedemptions,
      organization,
      email,
      expiresAt: dayEnd(draft.expiresAt),
    },
  };
}

export interface BatchDraft {
  readonly count: string;
  readonly prefix: string;
  readonly expiresAt: string;
}

export const EMPTY_BATCH_DRAFT: BatchDraft = {
  count: "",
  prefix: "",
  expiresAt: "",
};

export type BatchDraftError = "count" | "prefix" | "expiresAt";

export function toBatch(
  coupon: number,
  draft: BatchDraft,
  today: string
): FormResult<BatchRequest, BatchDraftError> {
  const count = inRange(draft.count, 1, MAX_BATCH);
  if (count === null) return fail("count");
  const prefix = draft.prefix.trim().toUpperCase();
  if (prefix && !PREFIX.test(prefix)) return fail("prefix");
  if (draft.expiresAt && draft.expiresAt < today) return fail("expiresAt");
  return {
    ok: true,
    value: {
      coupon,
      count,
      prefix: prefix || null,
      expiresAt: dayEnd(draft.expiresAt),
    },
  };
}

export interface PriceDraft {
  readonly key: string;
  readonly currency: string;
  readonly period: PricePeriod;
  readonly amount: string;
  readonly providers: readonly string[];
}

export type PricesDraftError =
  | "currency"
  | "amount"
  | "providers"
  | "duplicate";

export interface PricesDraftProblem {
  readonly row: number;
  readonly error: PricesDraftError;
}

export function toPrices(
  rows: readonly PriceDraft[]
): FormResult<PriceInput[], `${number}:${PricesDraftError}`> {
  const seen = new Set<string>();
  const prices: PriceInput[] = [];
  for (const [index, row] of rows.entries()) {
    const currency = row.currency.trim().toUpperCase();
    if (!CURRENCY.test(currency)) return fail(`${index}:currency`);
    const amount = inRange(row.amount, 1, Number.MAX_SAFE_INTEGER);
    if (amount === null) return fail(`${index}:amount`);
    if (row.providers.length === 0) return fail(`${index}:providers`);
    const key = `${currency}/${row.period}`;
    if (seen.has(key)) return fail(`${index}:duplicate`);
    seen.add(key);
    prices.push({
      currency,
      period: row.period,
      amount,
      providers: row.providers,
    });
  }
  return { ok: true, value: prices };
}

/** `"2:amount"` → `{ row: 2, error: "amount" }`. */
export function pricesProblem(error: string): PricesDraftProblem {
  const [row, kind] = error.split(":");
  return { row: Number(row), error: kind as PricesDraftError };
}

export function toCancelReason(text: string): string | null {
  const reason = text.trim();
  return reason && reason.length <= MAX_REASON ? reason : null;
}

export interface PlanDraft {
  readonly offer: string;
  readonly source: ManualPlanSource;
  readonly validUntil: string;
}

export type PlanDraftError = "offer" | "validUntil";

export function toSetPlan(
  draft: PlanDraft,
  today: string
): FormResult<SetPlanRequest, PlanDraftError> {
  if (!draft.offer) return fail("offer");
  if (draft.validUntil && draft.validUntil < today) return fail("validUntil");
  return {
    ok: true,
    value: {
      offer: draft.offer,
      source: draft.source,
      validUntil: dayEnd(draft.validUntil),
    },
  };
}
