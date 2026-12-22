import assert from "node:assert/strict";
import test from "node:test";
import {
  FALLBACK_OFFERS,
  loadTramaOffers,
  parseOffers,
} from "./trama-offers.ts";

const apiOffer = (overrides = {}) => ({
  code: "PRO",
  name: "Pro",
  currency: "CLP",
  monthlyPrice: 24990,
  annualPrice: 249900,
  limits: {
    members: 1,
    sharedBoards: 20,
    invitedReaders: 50,
    minRefreshSeconds: 10,
  },
  features: { platformConnection: true, emailSupport: true },
  sortOrder: 20,
  visible: true,
  purchasable: true,
  ...overrides,
});

test("keeps visible offers in display order and fills missing features as false", () => {
  const offers = parseOffers([
    apiOffer({ code: "TEAM", name: "Equipo", sortOrder: 30 }),
    apiOffer(),
    apiOffer({ code: "HIDDEN", visible: false }),
  ]);
  assert.deepEqual(
    offers.map((o) => o.code),
    ["PRO", "TEAM"],
  );
  assert.equal(offers[0].monthlyPrice, 24990);
  assert.equal(offers[0].features.saml, false);
});

test("drops offers with malformed limits or prices", () => {
  const offers = parseOffers([
    apiOffer(),
    apiOffer({ code: "BAD_LIMIT", limits: { members: "1" } }),
    apiOffer({ code: "BAD_PRICE", monthlyPrice: -1 }),
  ]);
  assert.deepEqual(
    offers.map((o) => o.code),
    ["PRO"],
  );
});

test("answers null when nothing is for sale", () => {
  assert.equal(parseOffers([]), null);
  assert.equal(parseOffers({ offers: [] }), null);
  assert.equal(parseOffers([apiOffer({ purchasable: false })]), null);
});

test("falls back to the seed catalog without an API base URL", async () => {
  assert.equal(await loadTramaOffers(""), FALLBACK_OFFERS);
});

test("falls back to the seed catalog when the API cannot be reached", async () => {
  assert.equal(await loadTramaOffers("http://127.0.0.1:9"), FALLBACK_OFFERS);
});
