export const LIMIT_KEYS = [
  "members",
  "sharedBoards",
  "invitedReaders",
  "minRefreshSeconds",
] as const;

export const FEATURE_KEYS = [
  "platformConnection",
  "teams",
  "earlyAccess",
  "saml",
  "emailSupport",
  "prioritySupport",
  "invoice",
] as const;

export type LimitKey = (typeof LIMIT_KEYS)[number];
export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** A null limit is unlimited. Prices are whole CLP with VAT. */
export type TramaOffer = {
  code: string;
  name: string;
  monthlyPrice: number | null;
  annualPrice: number | null;
  limits: Record<LimitKey, number | null>;
  features: Record<FeatureKey, boolean>;
  sortOrder: number;
  purchasable: boolean;
};

// Seed of miot_core.product_offer (migration V0.1.25__create_product_subscriptions.sql).
export const FALLBACK_OFFERS: TramaOffer[] = [
  {
    code: "STARTER",
    name: "Starter",
    monthlyPrice: 9990,
    annualPrice: 99900,
    limits: {
      members: 1,
      sharedBoards: 3,
      invitedReaders: 10,
      minRefreshSeconds: 60,
    },
    features: {
      platformConnection: false,
      teams: false,
      earlyAccess: false,
      saml: false,
      emailSupport: false,
      prioritySupport: false,
      invoice: false,
    },
    sortOrder: 10,
    purchasable: true,
  },
  {
    code: "PRO",
    name: "Pro",
    monthlyPrice: 19990,
    annualPrice: 199900,
    limits: {
      members: 1,
      sharedBoards: 20,
      invitedReaders: 50,
      minRefreshSeconds: 10,
    },
    features: {
      platformConnection: true,
      teams: false,
      earlyAccess: false,
      saml: false,
      emailSupport: true,
      prioritySupport: false,
      invoice: false,
    },
    sortOrder: 20,
    purchasable: true,
  },
  {
    code: "TEAM",
    name: "Equipo",
    monthlyPrice: 59990,
    annualPrice: 599900,
    limits: {
      members: 5,
      sharedBoards: null,
      invitedReaders: null,
      minRefreshSeconds: 10,
    },
    features: {
      platformConnection: true,
      teams: true,
      earlyAccess: true,
      saml: false,
      emailSupport: true,
      prioritySupport: true,
      invoice: false,
    },
    sortOrder: 30,
    purchasable: true,
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    monthlyPrice: null,
    annualPrice: null,
    limits: {
      members: null,
      sharedBoards: null,
      invitedReaders: null,
      minRefreshSeconds: null,
    },
    features: {
      platformConnection: true,
      teams: true,
      earlyAccess: true,
      saml: true,
      emailSupport: true,
      prioritySupport: true,
      invoice: true,
    },
    sortOrder: 40,
    purchasable: false,
  },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const priceOf = (value: unknown): number | null | undefined => {
  if (value === null) return null;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
};

function parseOffer(raw: unknown): TramaOffer | undefined {
  if (!isRecord(raw) || raw.visible === false) return undefined;
  const { code, name, limits, features, sortOrder } = raw;
  if (typeof code !== "string" || typeof name !== "string") return undefined;
  if (!isRecord(limits) || !isRecord(features)) return undefined;
  const monthlyPrice = priceOf(raw.monthlyPrice);
  const annualPrice = priceOf(raw.annualPrice);
  if (monthlyPrice === undefined || annualPrice === undefined) return undefined;

  const parsedLimits = {} as Record<LimitKey, number | null>;
  for (const key of LIMIT_KEYS) {
    const value = limits[key];
    if (value !== null && (typeof value !== "number" || value < 0))
      return undefined;
    parsedLimits[key] = value;
  }
  const parsedFeatures = {} as Record<FeatureKey, boolean>;
  for (const key of FEATURE_KEYS) parsedFeatures[key] = features[key] === true;

  return {
    code,
    name,
    monthlyPrice,
    annualPrice,
    limits: parsedLimits,
    features: parsedFeatures,
    sortOrder: typeof sortOrder === "number" ? sortOrder : 0,
    purchasable: raw.purchasable === true && monthlyPrice !== null,
  };
}

/** The visible offers in display order, or null when the body has no offer for sale. */
export function parseOffers(body: unknown): TramaOffer[] | null {
  if (!Array.isArray(body)) return null;
  const offers = body
    .map(parseOffer)
    .filter((offer): offer is TramaOffer => offer !== undefined)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return offers.some((offer) => offer.purchasable) ? offers : null;
}

export const OFFERS_REVALIDATE_SECONDS = 300;

export async function loadTramaOffers(
  apiBaseUrl: string | undefined = process.env.MIOT_MODULITH_URL,
): Promise<TramaOffer[]> {
  if (!apiBaseUrl) return FALLBACK_OFFERS;
  try {
    const response = await fetch(
      new URL("/api/v1/products/trama/offers", apiBaseUrl),
      {
        headers: { Accept: "application/json" },
        next: { revalidate: OFFERS_REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return FALLBACK_OFFERS;
    return parseOffers(await response.json()) ?? FALLBACK_OFFERS;
  } catch {
    return FALLBACK_OFFERS;
  }
}
