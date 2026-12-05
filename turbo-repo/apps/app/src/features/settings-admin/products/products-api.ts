"use client";

import useSWR, { useSWRConfig } from "swr";
import { ApiError, getJson, sendJson } from "../data/json-client";
import type {
  BatchRequest,
  BatchResult,
  Coupon,
  CreateCodeRequest,
  CreateCouponRequest,
  CreateOfferRequest,
  CreateProductRequest,
  Currency,
  Offer,
  OrganizationUsage,
  Page,
  PriceInput,
  Price,
  Product,
  PromotionCode,
  Redemption,
  SetPlanRequest,
  Subscriber,
  SubscriberSubscription,
  Summary,
  UpdateCouponRequest,
  UpdateOfferRequest,
  UpdateProductRequest,
} from "./products.types";

const ROOT = "/app/api/admin/platform/products";
const SWR_OPTIONS = { revalidateOnFocus: false } as const;

/** Wait after the last keystroke before a search request. */
export const SEARCH_DELAY_MS = 350;

export const PAGE_SIZE = 50;

function productUrl(product: string): string {
  return `${ROOT}/${encodeURIComponent(product)}`;
}

/** `path` with the non-empty `params`, in their order. */
export function withParams(
  path: string,
  params: Readonly<Record<string, string | number | boolean | null>>
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== "") query.set(key, String(value));
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

const PRODUCTS_KEY = "platform-products";

/** The PUT body that keeps everything of `product` except `patch`. */
export function productUpdate(
  product: Product,
  patch: Partial<UpdateProductRequest>
): UpdateProductRequest {
  return {
    name: product.name,
    description: product.description,
    status: product.status,
    expectedUpdatedAt: product.updatedAt,
    ...patch,
  };
}

export function useProducts() {
  const { data, error, isLoading, mutate } = useSWR<Product[], ApiError>(
    PRODUCTS_KEY,
    () => getJson<Product[]>(ROOT),
    SWR_OPTIONS
  );
  const create = async (request: CreateProductRequest) => {
    const created = await sendJson<Product>("POST", ROOT, request);
    await mutate();
    return created;
  };
  const update = async (code: string, request: UpdateProductRequest) => {
    try {
      const updated = await sendJson<Product>("PUT", productUrl(code), request);
      await mutate();
      return updated;
    } catch (error) {
      if (error instanceof ApiError && error.code === "product_changed") {
        void mutate();
      }
      throw error;
    }
  };
  return {
    products: data ?? [],
    isLoading,
    error: error ?? null,
    create,
    update,
  };
}

export function useSummary(product: string) {
  const { data, error, isLoading } = useSWR<Summary, ApiError>(
    ["platform-product-summary", product],
    () => getJson<Summary>(`${productUrl(product)}/summary`),
    SWR_OPTIONS
  );
  return { summary: data ?? null, isLoading, error: error ?? null };
}

function offersKey(product: string) {
  return ["platform-product-offers", product] as const;
}

/** A plan's name by its code; an unknown code is its own name. */
export function useOfferNames(product: string): (code: string) => string {
  const { offers } = useOffers(product);
  const names = new Map(offers.map((offer) => [offer.code, offer.name]));
  return (code) => names.get(code) ?? code;
}

/** Every plan of the product, archived ones too, with creating, editing and archiving. */
export function useOffers(product: string) {
  const { mutate: mutateKey } = useSWRConfig();
  const url = `${productUrl(product)}/offers`;
  const { data, error, isLoading, mutate } = useSWR<Offer[], ApiError>(
    offersKey(product),
    () => getJson<Offer[]>(url),
    SWR_OPTIONS
  );
  const after = async <T>(result: T) => {
    await Promise.all([mutate(), mutateKey(PRODUCTS_KEY)]);
    return result;
  };
  const offerUrl = (code: string) => `${url}/${encodeURIComponent(code)}`;
  return {
    offers: data ?? [],
    isLoading,
    error: error ?? null,
    create: async (request: CreateOfferRequest) =>
      after(await sendJson<Offer>("POST", url, request)),
    update: async (code: string, request: UpdateOfferRequest) =>
      after(await sendJson<Offer>("PUT", offerUrl(code), request)),
    setArchived: async (code: string, archived: boolean) =>
      after(
        await sendJson<Offer>(
          "POST",
          `${offerUrl(code)}/${archived ? "archive" : "unarchive"}`,
          {}
        )
      ),
  };
}

/** The currencies a price or a coupon may use, with their decimals. */
export function useCurrencies() {
  const { data, error, isLoading } = useSWR<Currency[], ApiError>(
    "platform-currencies",
    () => getJson<Currency[]>(`${ROOT}/catalog/currencies`),
    { ...SWR_OPTIONS, revalidateIfStale: false }
  );
  return { currencies: data ?? [], isLoading, error: error ?? null };
}

/** Every price of one plan, inactive ones too, with the replacement of its active prices. */
export function usePrices(product: string, offer: string) {
  const url = `${productUrl(product)}/offers/${encodeURIComponent(offer)}/prices`;
  const { mutate: mutateKey } = useSWRConfig();
  const { data, error, isLoading, mutate } = useSWR<Price[], ApiError>(
    url,
    getJson<Price[]>,
    SWR_OPTIONS
  );
  const save = async (
    prices: readonly PriceInput[],
    initialIds: readonly number[]
  ) => {
    const current = await getJson<Price[]>(url);
    const currentIds = current
      .filter((price) => price.active)
      .map((price) => price.id);
    if (
      currentIds.length !== initialIds.length ||
      currentIds.some((id) => !initialIds.includes(id))
    ) {
      await mutate(current, { revalidate: false });
      return false;
    }
    await sendJson<Price[]>("PUT", url, { prices });
    await Promise.all([
      mutate(),
      mutateKey(offersKey(product)),
      mutateKey(PRODUCTS_KEY),
    ]);
    return true;
  };
  return { prices: data ?? [], isLoading, error: error ?? null, save };
}

export function useCoupons(product: string) {
  const { mutate: mutateKey } = useSWRConfig();
  const {
    data,
    error,
    isLoading,
    mutate: mutateCoupons,
  } = useSWR<Coupon[], ApiError>(
    ["platform-product-coupons", product],
    () => getJson<Coupon[]>(`${productUrl(product)}/coupons`),
    SWR_OPTIONS
  );
  const mutate = () => Promise.all([mutateCoupons(), mutateKey(PRODUCTS_KEY)]);
  const create = async (request: CreateCouponRequest) => {
    const created = await sendJson<Coupon>(
      "POST",
      `${productUrl(product)}/coupons`,
      request
    );
    await mutate();
    return created;
  };
  const update = async (id: number, request: UpdateCouponRequest) => {
    const updated = await sendJson<Coupon>(
      "PUT",
      `${productUrl(product)}/coupons/${id}`,
      request
    );
    await mutate();
    return updated;
  };
  const deactivate = async (id: number) => {
    const updated = await sendJson<Coupon>(
      "POST",
      `${productUrl(product)}/coupons/${id}/deactivate`,
      {}
    );
    await mutate();
    return updated;
  };
  return {
    coupons: data ?? [],
    isLoading,
    error: error ?? null,
    create,
    update,
    deactivate,
    reload: () => mutate(),
  };
}

export interface CodeFilters {
  readonly active: "" | "true" | "false";
  readonly text: string;
}

export function usePromotionCodes(
  product: string,
  coupon: number | null,
  filters: CodeFilters,
  page: number
) {
  const url =
    coupon === null
      ? null
      : withParams(`${productUrl(product)}/promotion-codes`, {
          coupon,
          active: filters.active,
          text: filters.text.trim(),
          page,
          size: PAGE_SIZE,
        });
  const { data, error, isLoading, mutate } = useSWR<
    Page<PromotionCode>,
    ApiError
  >(url, getJson<Page<PromotionCode>>, SWR_OPTIONS);
  const create = async (request: CreateCodeRequest) => {
    const created = await sendJson<PromotionCode>(
      "POST",
      `${productUrl(product)}/promotion-codes`,
      request
    );
    await mutate();
    return created;
  };
  const generate = async (request: BatchRequest) => {
    const created = await sendJson<BatchResult>(
      "POST",
      `${productUrl(product)}/promotion-codes/batch`,
      request
    );
    await mutate();
    return created;
  };
  const deactivate = async (code: string) => {
    const updated = await sendJson<PromotionCode>(
      "POST",
      `${productUrl(product)}/promotion-codes/${encodeURIComponent(code)}/deactivate`,
      {}
    );
    await mutate();
    return updated;
  };
  return {
    page: data ?? null,
    isLoading,
    error: error ?? null,
    create,
    generate,
    deactivate,
  };
}

export function useRedemptions(
  product: string,
  coupon: number | null,
  text: string,
  page: number
) {
  const url =
    coupon === null
      ? null
      : withParams(`${productUrl(product)}/redemptions`, {
          coupon,
          text: text.trim(),
          page,
          size: PAGE_SIZE,
        });
  const { data, error, isLoading } = useSWR<Page<Redemption>, ApiError>(
    url,
    getJson<Page<Redemption>>,
    SWR_OPTIONS
  );
  return { page: data ?? null, isLoading, error: error ?? null };
}

export interface SubscriberFilters {
  readonly status: string;
  readonly offer: string;
  readonly source: string;
  readonly text: string;
}

export const NO_SUBSCRIBER_FILTERS: SubscriberFilters = {
  status: "",
  offer: "",
  source: "",
  text: "",
};

export function useSubscribers(
  product: string,
  filters: SubscriberFilters,
  page: number
) {
  const url = withParams(`${productUrl(product)}/subscribers`, {
    status: filters.status,
    offer: filters.offer,
    source: filters.source,
    text: filters.text.trim(),
    page,
    size: PAGE_SIZE,
  });
  const { data, error, isLoading, mutate } = useSWR<Page<Subscriber>, ApiError>(
    url,
    getJson<Page<Subscriber>>,
    SWR_OPTIONS
  );
  return {
    page: data ?? null,
    isLoading,
    error: error ?? null,
    reload: () => mutate(),
  };
}

export function useOrganizationUsage(
  product: string,
  slug: string | null,
  from: string,
  to: string
) {
  const url =
    slug === null
      ? null
      : withParams(
          `${productUrl(product)}/orgs/${encodeURIComponent(slug)}/usage`,
          { from, to }
        );
  const { data, error, isLoading } = useSWR<OrganizationUsage, ApiError>(
    url,
    getJson<OrganizationUsage>,
    SWR_OPTIONS
  );
  return { usage: data ?? null, isLoading, error: error ?? null };
}

export function cancelSubscription(
  product: string,
  id: string,
  reason: string
): Promise<SubscriberSubscription> {
  return sendJson<SubscriberSubscription>(
    "POST",
    `${productUrl(product)}/subscriptions/${encodeURIComponent(id)}/cancel`,
    { reason }
  );
}

export function setOrganizationPlan(
  slug: string,
  product: string,
  request: SetPlanRequest
): Promise<unknown> {
  return sendJson<unknown>(
    "PUT",
    `/app/api/admin/platform/orgs/${encodeURIComponent(slug)}/products/${encodeURIComponent(product)}/plan`,
    request
  );
}

/** The backend's refusal as one line: its message and its code, e.g. "The code already exists (promo_code_exists)". */
export function refusalText(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || !error.message) return fallback;
  if (
    error instanceof ApiError &&
    error.message === `Request failed with status ${error.status}`
  ) {
    return `${fallback} (${error.status})`;
  }
  const code = (error as ApiError).code;
  return code ? `${error.message} (${code})` : error.message;
}
