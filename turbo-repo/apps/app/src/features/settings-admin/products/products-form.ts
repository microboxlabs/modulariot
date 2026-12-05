import type {
  BatchRequest,
  CouponType,
  CreateCodeRequest,
  CreateCouponRequest,
  CreateOfferRequest,
  CreateProductRequest,
  FeatureDefinition,
  LimitDefinition,
  ManualPlanSource,
  PriceInput,
  PricePeriod,
  SetPlanRequest,
  UpdateCouponRequest,
  UpdateOfferRequest,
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
export const MAX_OFFER_DESCRIPTION = 280;
const MAX_MONTHS = 36;
const MAX_BATCH = 500;
const MAX_REASON = 500;
const MAX_INT = 2_147_483_647;
const OFFER_CODE = /^[A-Z][A-Z0-9_]{0,31}$/;
const DEFINITION_KEY = /^[a-z][A-Za-z0-9]{0,39}$/;
const MAX_DEFINITIONS = 30;
const MAX_UNIT = 16;

/** Decimals of each known currency, by code. Empty when the list is not loaded. */
export type CurrencyDecimals = ReadonlyMap<string, number>;

function fail<E extends string>(error: E): { ok: false; error: E } {
  return { ok: false, error };
}

function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!WHOLE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

/** A three-letter code, and one of the platform's currencies once their list is loaded. */
function knownCurrency(
  currency: string,
  currencies: CurrencyDecimals
): boolean {
  return (
    CURRENCY.test(currency) &&
    (currencies.size === 0 || currencies.has(currency))
  );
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
  draft: CouponDraft,
  currencies: CurrencyDecimals = new Map()
): FormResult<CreateCouponRequest, CouponDraftError> {
  const base = couponWindow(draft);
  if (!base.ok) return base;
  const currency = hasCurrency(draft.type)
    ? draft.currency.trim().toUpperCase()
    : null;
  if (currency !== null && !knownCurrency(currency, currencies)) {
    return fail("currency");
  }
  const value = couponValue(draft.type, draft.value);
  if (value === undefined) return fail("value");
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
  rows: readonly PriceDraft[],
  currencies: CurrencyDecimals = new Map()
): FormResult<PriceInput[], `${number}:${PricesDraftError}`> {
  const seen = new Set<string>();
  const prices: PriceInput[] = [];
  for (const [index, row] of rows.entries()) {
    const currency = row.currency.trim().toUpperCase();
    if (!knownCurrency(currency, currencies)) return fail(`${index}:currency`);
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

export interface LimitDraft {
  readonly unlimited: boolean;
  readonly value: string;
}

export function offerDescriptionLength(description: string): number {
  return Array.from(description).length;
}

export interface OfferDraft {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly currency: string;
  readonly monthlyPrice: string;
  readonly annualPrice: string;
  readonly sortOrder: string;
  readonly visible: boolean;
  readonly purchasable: boolean;
  readonly limits: Readonly<Record<string, LimitDraft>>;
  readonly features: Readonly<Record<string, boolean>>;
}

export type OfferDraftError =
  | "code"
  | "name"
  | "description"
  | "currency"
  | "monthlyPrice"
  | "annualPrice"
  | "sortOrder"
  | `limit:${string}`;

/** An empty price is none (null); anything else is a whole amount above zero. Undefined means invalid. */
function optionalPrice(text: string): number | null | undefined {
  if (!text.trim()) return null;
  return inRange(text, 1, Number.MAX_SAFE_INTEGER) ?? undefined;
}

function offerFields(
  draft: OfferDraft,
  limitKeys: readonly string[],
  featureKeys: readonly string[]
): FormResult<UpdateOfferRequest, OfferDraftError> {
  const name = draft.name.trim();
  if (!name || name.length > MAX_NAME) return fail("name");
  const description = draft.description.trim();
  if (offerDescriptionLength(description) > MAX_OFFER_DESCRIPTION) {
    return fail("description");
  }
  let sortOrder: number | undefined;
  if (draft.sortOrder.trim()) {
    const order = inRange(draft.sortOrder, 0, MAX_INT);
    if (order === null) return fail("sortOrder");
    sortOrder = order;
  }
  const limits: Record<string, number | null> = {};
  for (const key of limitKeys) {
    const limit = draft.limits[key] ?? { unlimited: true, value: "" };
    if (limit.unlimited) {
      limits[key] = null;
      continue;
    }
    const value = inRange(limit.value, 0, MAX_INT);
    if (value === null) return fail(`limit:${key}`);
    limits[key] = value;
  }
  const features: Record<string, boolean> = {};
  for (const key of featureKeys) features[key] = draft.features[key] ?? false;
  return {
    ok: true,
    value: {
      name,
      description,
      limits,
      features,
      ...(sortOrder === undefined ? {} : { sortOrder }),
      visible: draft.visible,
      purchasable: draft.purchasable,
    },
  };
}

/** An edit carries no prices, so the backend keeps them; the prices editor changes them. */
export function toUpdateOffer(
  draft: OfferDraft,
  limitKeys: readonly string[],
  featureKeys: readonly string[]
): FormResult<UpdateOfferRequest, OfferDraftError> {
  return offerFields(draft, limitKeys, featureKeys);
}

export function toCreateOffer(
  draft: OfferDraft,
  limitKeys: readonly string[],
  featureKeys: readonly string[],
  currencies: CurrencyDecimals = new Map()
): FormResult<CreateOfferRequest, OfferDraftError> {
  const code = draft.code.trim().toUpperCase();
  if (!OFFER_CODE.test(code)) return fail("code");
  const currency = draft.currency.trim().toUpperCase();
  if (!knownCurrency(currency, currencies)) return fail("currency");
  const monthlyPrice = optionalPrice(draft.monthlyPrice);
  if (monthlyPrice === undefined) return fail("monthlyPrice");
  if (monthlyPrice === null && draft.purchasable) return fail("monthlyPrice");
  const annualPrice = optionalPrice(draft.annualPrice);
  if (annualPrice === undefined) return fail("annualPrice");
  const fields = offerFields(draft, limitKeys, featureKeys);
  if (!fields.ok) return fields;
  return {
    ok: true,
    value: { code, currency, monthlyPrice, annualPrice, ...fields.value },
  };
}

export interface DefinitionRow {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  /** Already saved: its key no longer changes. */
  readonly saved: boolean;
  /** Marked for removal on save. */
  readonly removed: boolean;
}

export type DefinitionKind = "limits" | "features";
export type DefinitionProblem =
  | "key"
  | "name"
  | "unit"
  | "duplicate"
  | "tooMany";
export type DefinitionsError =
  `${DefinitionKind}:${number}:${DefinitionProblem}`;

/** "Tableros compartidos" → "tablerosCompartidos": a valid key for a new definition. */
export function keyFromName(name: string): string {
  const words = name
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .replaceAll(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const key = words
    .map((word, index) => {
      const lower = word.toLowerCase();
      return index === 0
        ? lower
        : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("")
    .replace(/^\d+/, "");
  return (key.charAt(0).toLowerCase() + key.slice(1)).slice(0, 40);
}

function definitionRows(
  kind: DefinitionKind,
  rows: readonly DefinitionRow[]
): FormResult<DefinitionRow[], DefinitionsError> {
  const kept = rows.filter((row) => !row.removed);
  if (kept.length > MAX_DEFINITIONS) return fail(`${kind}:0:tooMany`);
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    if (row.removed) continue;
    const key = row.key.trim();
    if (!DEFINITION_KEY.test(key)) return fail(`${kind}:${index}:key`);
    if (seen.has(key)) return fail(`${kind}:${index}:duplicate`);
    seen.add(key);
    const name = row.name.trim();
    if (!name || name.length > MAX_NAME) return fail(`${kind}:${index}:name`);
    if (row.unit.trim().length > MAX_UNIT) return fail(`${kind}:${index}:unit`);
  }
  return { ok: true, value: kept };
}

export function toDefinitions(
  limits: readonly DefinitionRow[],
  features: readonly DefinitionRow[]
): FormResult<
  {
    limitDefinitions: LimitDefinition[];
    featureDefinitions: FeatureDefinition[];
  },
  DefinitionsError
> {
  const limitRows = definitionRows("limits", limits);
  if (!limitRows.ok) return limitRows;
  const featureRows = definitionRows("features", features);
  if (!featureRows.ok) return featureRows;
  return {
    ok: true,
    value: {
      limitDefinitions: limitRows.value.map((row) => ({
        key: row.key.trim(),
        name: row.name.trim(),
        unit: textOrNull(row.unit),
      })),
      featureDefinitions: featureRows.value.map((row) => ({
        key: row.key.trim(),
        name: row.name.trim(),
      })),
    },
  };
}

/** `"limits:2:name"` → its parts. */
export function definitionsProblem(error: DefinitionsError): {
  kind: DefinitionKind;
  row: number;
  problem: DefinitionProblem;
} {
  const [kind, row, problem] = error.split(":");
  return {
    kind: kind as DefinitionKind,
    row: Number(row),
    problem: problem as DefinitionProblem,
  };
}
