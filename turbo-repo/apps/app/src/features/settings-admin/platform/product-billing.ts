"use client";

import useSWR from "swr";
import { getJson, type ApiError } from "../data/json-client";

/** The product whose plan the organization screens show. */
export const TRAMA_PRODUCT = "trama";

export type PlanStatus = "NONE" | "TRIAL" | "ACTIVE" | "PAST_DUE" | "CANCELED";

/** `ProductPlans.PlanView`, the fields the screens use. */
export interface ProductPlan {
  readonly product: string;
  readonly status: PlanStatus;
  readonly offer: { readonly code: string; readonly name: string } | null;
  readonly validUntil: string | null;
  readonly source: string | null;
}

function planUrl(slug: string, product: string): string {
  return `/app/api/admin/platform/orgs/${encodeURIComponent(slug)}/products/${encodeURIComponent(product)}/plan`;
}

/** The organization's plan of the product in force. */
export function useOrgProductPlan(slug: string, product: string) {
  const { data, error, isLoading } = useSWR<ProductPlan, ApiError>(
    ["platform-org-product-plan", slug, product],
    () => getJson<ProductPlan>(planUrl(slug, product)),
    { revalidateOnFocus: false }
  );
  return { plan: data ?? null, isLoading, error: error ?? null };
}
