import type {
  Coupon,
  CouponType,
  Offer,
  Product,
  ProductStatus,
} from "./products.types";

export interface ProductFilters {
  readonly status: "" | ProductStatus;
  readonly text: string;
}

export const NO_PRODUCT_FILTERS: ProductFilters = { status: "", text: "" };

function matches(text: string, ...fields: (string | null)[]): boolean {
  const query = text.trim().toLowerCase();
  if (!query) return true;
  return fields.some((field) => field?.toLowerCase().includes(query));
}

export function filterProducts(
  products: readonly Product[],
  filters: ProductFilters
): Product[] {
  return products.filter(
    (product) =>
      (!filters.status || product.status === filters.status) &&
      matches(filters.text, product.code, product.name, product.description)
  );
}

export interface CouponFilters {
  readonly state: "" | "active" | "inactive";
  readonly type: "" | CouponType;
  readonly text: string;
}

export const NO_COUPON_FILTERS: CouponFilters = {
  state: "",
  type: "",
  text: "",
};

function stateOf(coupon: Coupon): "active" | "inactive" {
  return coupon.active ? "active" : "inactive";
}

export function filterCoupons(
  coupons: readonly Coupon[],
  filters: CouponFilters
): Coupon[] {
  return coupons.filter(
    (coupon) =>
      (!filters.state || stateOf(coupon) === filters.state) &&
      (!filters.type || coupon.type === filters.type) &&
      matches(filters.text, coupon.name, coupon.offers.join(" "))
  );
}

function locale(lang: string): string {
  return lang === "en" ? "en-US" : "es-CL";
}

export function formatDate(iso: string | null, lang: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(locale(lang), {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string | null, lang: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(locale(lang), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

/** "CLP 19.990", "USD 24,00": the amount with the currency's decimals when they are known. */
export function formatAmount(
  amount: number,
  currency: string | null,
  lang: string,
  decimals?: number
): string {
  const number = new Intl.NumberFormat(
    locale(lang),
    decimals === undefined
      ? undefined
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }
  ).format(amount);
  return currency ? `${currency} ${number}` : number;
}

export function formatCount(value: number, lang: string): string {
  return new Intl.NumberFormat(locale(lang)).format(value);
}

/** The coupon's discount as one short text: "CLP 4.990", "20 %", "CLP 2.000 menos", or "" for a courtesy. */
export function couponValueText(
  coupon: Pick<Coupon, "type" | "value" | "currency">,
  lang: string,
  amountOffSuffix: string,
  decimals?: number
): string {
  if (coupon.value === null) return "";
  if (coupon.type === "PERCENT_OFF") return `${coupon.value} %`;
  const amount = formatAmount(coupon.value, coupon.currency, lang, decimals);
  return coupon.type === "AMOUNT_OFF" ? `${amount} ${amountOffSuffix}` : amount;
}

/** "3 / 100", or "3 / ∞" without a cap. */
export function usesText(used: number, max: number | null): string {
  return `${used} / ${max ?? "∞"}`;
}

/** Pages of `size` needed for `total`, at least one. */
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

export type OfferStateFilter = "" | "current" | "archived";

/** Current plans first, each group in its sort order. */
export function sortOffers(
  offers: readonly Offer[],
  state: OfferStateFilter
): Offer[] {
  return offers
    .filter((offer) => {
      if (state === "current") return !offer.archived;
      if (state === "archived") return offer.archived;
      return true;
    })
    .sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) || a.sortOrder - b.sortOrder
    );
}

/** "TR" for "Trama", "PA" for "Plan anual": a short mark for a product without a logo. */
export function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]!.charAt(0) + words[1]!.charAt(0)).toUpperCase();
}
