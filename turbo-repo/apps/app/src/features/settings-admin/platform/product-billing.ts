"use client";

import useSWR from "swr";
import { getJson, sendJson, type ApiError } from "../data/json-client";

/** The product whose codes and plans the platform screens manage. */
export const TRAMA_PRODUCT = "trama";

/** `PromoCodes.PromoView`. Instants are ISO-8601. */
export interface PromoCode {
  readonly code: string;
  readonly product: string;
  readonly offers: readonly string[];
  readonly introPrice: number;
  readonly introMonths: number;
  readonly maxRedemptions: number | null;
  readonly redemptions: number;
  readonly validFrom: string | null;
  readonly validUntil: string | null;
  readonly active: boolean;
  readonly createdAt: string;
}

/** `PromoCodes.CreateRequest`. */
export interface CreatePromoCodeRequest {
  readonly code: string;
  readonly offers: readonly string[];
  readonly introPrice: number;
  readonly introMonths: number;
  readonly maxRedemptions: number | null;
  readonly validFrom: string | null;
  readonly validUntil: string | null;
}

/** `ProductOffers.OfferView`, the fields the screens use. */
export interface ProductOffer {
  readonly code: string;
  readonly name: string;
  readonly currency: string;
  readonly monthlyPrice: number | null;
  readonly purchasable: boolean;
}

export type PlanStatus = "NONE" | "TRIAL" | "ACTIVE" | "PAST_DUE" | "CANCELED";

/** `ProductPlans.PlanView`, the fields the screens use. */
export interface ProductPlan {
  readonly product: string;
  readonly status: PlanStatus;
  readonly offer: { readonly code: string; readonly name: string } | null;
  readonly validUntil: string | null;
  readonly source: string | null;
}

/** `ProductPlan.Source`, the values a platform owner may set. */
export const MANUAL_PLAN_SOURCES = ["MANUAL", "PROMO"] as const;
export type ManualPlanSource = (typeof MANUAL_PLAN_SOURCES)[number];

/** `ProductPlans.SetPlanRequest`. */
export interface SetPlanRequest {
  readonly offer: string;
  readonly source: ManualPlanSource;
  readonly validUntil: string | null;
}

function productUrl(product: string): string {
  return `/app/api/admin/platform/products/${encodeURIComponent(product)}`;
}

function planUrl(slug: string, product: string): string {
  return `/app/api/admin/platform/orgs/${encodeURIComponent(slug)}/products/${encodeURIComponent(product)}/plan`;
}

/** The product's discount codes, with create and deactivate. */
export function usePromoCodes(product: string) {
  const { data, error, isLoading, mutate } = useSWR<PromoCode[], ApiError>(
    ["platform-promo-codes", product],
    () => getJson<PromoCode[]>(`${productUrl(product)}/promo-codes`),
    { revalidateOnFocus: false }
  );
  const create = async (request: CreatePromoCodeRequest) => {
    const created = await sendJson<PromoCode>(
      "POST",
      `${productUrl(product)}/promo-codes`,
      request
    );
    await mutate();
    return created;
  };
  const deactivate = async (code: string) => {
    const updated = await sendJson<PromoCode>(
      "POST",
      `${productUrl(product)}/promo-codes/${encodeURIComponent(code)}/deactivate`,
      {}
    );
    await mutate();
    return updated;
  };
  return {
    codes: data ?? [],
    isLoading,
    error: error ?? null,
    create,
    deactivate,
  };
}

/** The product's visible offers. */
export function useProductOffers(product: string) {
  const { data, error, isLoading } = useSWR<ProductOffer[], ApiError>(
    ["platform-product-offers", product],
    () => getJson<ProductOffer[]>(`${productUrl(product)}/offers`),
    { revalidateOnFocus: false }
  );
  return { offers: data ?? [], isLoading, error: error ?? null };
}

/** The organization's plan of the product in force, with save. */
export function useOrgProductPlan(slug: string, product: string) {
  const { data, error, isLoading, mutate } = useSWR<ProductPlan, ApiError>(
    ["platform-org-product-plan", slug, product],
    () => getJson<ProductPlan>(planUrl(slug, product)),
    { revalidateOnFocus: false }
  );
  const save = async (request: SetPlanRequest) => {
    const saved = await sendJson<ProductPlan>(
      "PUT",
      planUrl(slug, product),
      request
    );
    await mutate(saved, { revalidate: false });
    return saved;
  };
  return { plan: data ?? null, isLoading, error: error ?? null, save };
}

/** The backend's refusal as one line: its message and its code, e.g. "The code already exists (promo_code_exists)". */
export function refusalText(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || !error.message) return fallback;
  const code = (error as ApiError).code;
  return code ? `${error.message} (${code})` : error.message;
}
