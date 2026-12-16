/** Shapes of `/api/v1/platform/products/**` (miot-core `PlatformProductBillingResource`). Instants are ISO-8601. */

export type ProductStatus = "ACTIVE" | "ARCHIVED";

export interface LimitDefinition {
  readonly key: string;
  readonly name: string;
  readonly unit: string | null;
}

export interface FeatureDefinition {
  readonly key: string;
  readonly name: string;
}

export interface CurrencyAmount {
  readonly currency: string;
  readonly amount: number;
}

export interface ProductStats {
  readonly offers: number;
  readonly organizations: number;
  readonly activeSubscriptions: number;
  readonly activeCoupons: number;
  readonly monthlyRecurring: readonly CurrencyAmount[];
}

export interface Product {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly status: ProductStatus;
  readonly createdAt: string | null;
  readonly updatedAt: string | null;
  readonly limitDefinitions: readonly LimitDefinition[];
  readonly featureDefinitions: readonly FeatureDefinition[];
  readonly stats: ProductStats;
}

export interface Currency {
  readonly code: string;
  readonly name: string;
  readonly decimals: number;
}

export interface CreateProductRequest {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
}

export interface UpdateProductRequest {
  readonly name: string;
  readonly description: string | null;
  readonly status: ProductStatus;
  readonly expectedUpdatedAt: string | null;
  readonly limitDefinitions?: readonly LimitDefinition[];
  readonly featureDefinitions?: readonly FeatureDefinition[];
}

export type PricePeriod = "MONTHLY" | "ANNUAL";

export interface Price {
  readonly id: number;
  readonly offer: string;
  readonly currency: string;
  readonly period: PricePeriod;
  readonly amount: number;
  readonly providers: readonly string[];
  readonly active: boolean;
}

export interface PriceInput {
  readonly currency: string;
  readonly period: PricePeriod;
  readonly amount: number;
  readonly providers: readonly string[];
}

/** `ProductOffers.PlatformOfferView`. Limits and features follow the product's definitions; a null limit is unlimited. */
export interface Offer {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly currency: string;
  readonly monthlyPrice: number | null;
  readonly annualPrice: number | null;
  readonly limits: Readonly<Record<string, number | null>>;
  readonly features: Readonly<Record<string, boolean>>;
  readonly sortOrder: number;
  readonly visible: boolean;
  readonly purchasable: boolean;
  readonly archived: boolean;
  readonly prices: readonly Price[];
}

/** Carries no prices: the backend keeps them, and the prices editor changes them. */
export interface UpdateOfferRequest {
  readonly name: string;
  /** Empty clears it. */
  readonly description: string;
  readonly limits: Readonly<Record<string, number | null>>;
  readonly features: Readonly<Record<string, boolean>>;
  readonly sortOrder?: number;
  readonly visible: boolean;
  readonly purchasable: boolean;
}

export interface CreateOfferRequest extends UpdateOfferRequest {
  readonly code: string;
  /** Fixed once created. */
  readonly currency: string;
  readonly monthlyPrice: number | null;
  readonly annualPrice: number | null;
}

export const COUPON_TYPES = [
  "INTRO_PRICE",
  "PERCENT_OFF",
  "AMOUNT_OFF",
  "COURTESY",
] as const;
export type CouponType = (typeof COUPON_TYPES)[number];

export interface Coupon {
  readonly id: number;
  readonly product: string;
  readonly name: string;
  readonly type: CouponType;
  readonly value: number | null;
  readonly currency: string | null;
  readonly months: number;
  readonly offers: readonly string[];
  readonly validFrom: string | null;
  readonly validUntil: string | null;
  readonly maxRedemptions: number | null;
  readonly redemptions: number;
  readonly active: boolean;
  readonly createdAt: string;
}

export interface CreateCouponRequest {
  readonly name: string;
  readonly type: CouponType;
  readonly value: number | null;
  readonly currency: string | null;
  readonly months: number;
  readonly offers: readonly string[];
  readonly validFrom: string | null;
  readonly validUntil: string | null;
  readonly maxRedemptions: number | null;
}

export interface UpdateCouponRequest {
  readonly name: string;
  readonly offers: readonly string[];
  readonly validFrom: string | null;
  readonly validUntil: string | null;
  readonly maxRedemptions: number | null;
}

export interface CouponRef {
  readonly id: number;
  readonly name: string;
  readonly type: CouponType;
}

export interface OrganizationRef {
  readonly slug: string;
  readonly name: string;
}

export interface PromotionCode {
  readonly id: number;
  readonly code: string;
  readonly coupon: CouponRef;
  readonly maxRedemptions: number | null;
  readonly redemptions: number;
  readonly organization: OrganizationRef | null;
  readonly email: string | null;
  readonly expiresAt: string | null;
  readonly active: boolean;
  readonly createdAt: string;
}

export interface CreateCodeRequest {
  readonly coupon: number;
  readonly code: string | null;
  readonly maxRedemptions: number | null;
  readonly organization: string | null;
  readonly email: string | null;
  readonly expiresAt: string | null;
}

export interface BatchRequest {
  readonly coupon: number;
  readonly count: number;
  readonly prefix: string | null;
  readonly expiresAt: string | null;
}

export interface BatchResult {
  readonly coupon: CouponRef;
  readonly codes: readonly PromotionCode[];
}

export interface Redemption {
  readonly id: number;
  readonly code: string;
  readonly coupon: CouponRef;
  readonly organization: OrganizationRef;
  readonly subscriptionId: string | null;
  readonly offer: string | null;
  readonly planValidUntil: string | null;
  readonly redeemedBy: string | null;
  readonly redeemedAt: string;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly size: number;
}

export const PLAN_STATUSES = [
  "NONE",
  "TRIAL",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PLAN_SOURCES = [
  "SUBSCRIPTION",
  "TRIAL",
  "MANUAL",
  "PROMO",
] as const;
export type PlanSource = (typeof PLAN_SOURCES)[number];

export type SubscriptionStatus = "PENDING" | "ACTIVE" | "PAST_DUE" | "CANCELED";

/** Filter values of the subscribers list: a plan status, or PENDING for a checkout not paid yet. */
export const SUBSCRIBER_STATUSES = [
  "ACTIVE",
  "TRIAL",
  "PAST_DUE",
  "CANCELED",
  "PENDING",
] as const;

export interface SubscriberPlan {
  readonly status: PlanStatus;
  readonly offer: { readonly code: string; readonly name: string } | null;
  readonly source: string | null;
  readonly validUntil: string | null;
}

export interface SubscriberSubscription {
  readonly id: string;
  readonly status: SubscriptionStatus;
  readonly offer: string;
  readonly period: PricePeriod;
  readonly amount: number;
  readonly listAmount: number;
  readonly currency: string;
  readonly paidUntil: string | null;
  readonly lastChargeAt: string | null;
  readonly promotionCode: string | null;
  readonly createdAt: string;
  readonly canceledAt: string | null;
  readonly canceledBy: string | null;
  readonly cancelReason: string | null;
}

export interface Subscriber {
  readonly organization: OrganizationRef;
  readonly members: number;
  readonly plan: SubscriberPlan;
  readonly subscription: SubscriberSubscription | null;
}

export interface Summary {
  readonly product: string;
  readonly organizations: number;
  readonly byOffer: Readonly<Record<string, number>>;
  readonly bySource: Readonly<Record<string, number>>;
  readonly activeSubscriptions: number;
  readonly payingOrganizations: number;
  readonly monthlyRecurring: readonly CurrencyAmount[];
  readonly redemptionsByCoupon: readonly {
    readonly couponId: number;
    readonly name: string;
    readonly type: CouponType;
    readonly redemptions: number;
  }[];
}

export interface UsageReport {
  readonly userId: string;
  readonly installation: string;
  readonly appVersion: string | null;
  readonly platform: string | null;
  readonly reportedAt: string;
  readonly reportDay: string;
  readonly counters: Readonly<Record<string, number>> | null;
}

export interface OrganizationUsage {
  readonly product: string;
  readonly slug: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly reports: readonly UsageReport[];
}

/** The plan sources a platform owner may set. */
export const MANUAL_PLAN_SOURCES = ["MANUAL", "PROMO"] as const;
export type ManualPlanSource = (typeof MANUAL_PLAN_SOURCES)[number];

export interface SetPlanRequest {
  readonly offer: string;
  readonly source: ManualPlanSource;
  readonly validUntil: string | null;
}
