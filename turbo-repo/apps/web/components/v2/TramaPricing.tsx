"use client";

import { useState } from "react";
import type { FeatureKey, LimitKey, TramaOffer } from "../../lib/trama-offers";
import { Check, btnPrimary, btnSecondary } from "./sections/shared";

type Tab = "planes" | "enterprise";
type Period = "monthly" | "annual";

const clp = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});

const LIMIT_LABELS: Record<LimitKey, string> = {
  members: "Miembros",
  sharedBoards: "Tableros compartidos",
  invitedReaders: "Lectores invitados",
  minRefreshSeconds: "Actualización mínima de datos",
};

const FEATURE_LABELS: Record<FeatureKey, string> = {
  platformConnection: "Conexión a la plataforma ModularIoT",
  teams: "Equipos",
  earlyAccess: "Acceso anticipado a funciones nuevas",
  saml: "Inicio de sesión SAML",
  emailSupport: "Soporte por correo",
  prioritySupport: "Soporte prioritario",
  invoice: "Pago con factura",
};

function limitValue(key: LimitKey, value: number | null): string {
  if (key === "minRefreshSeconds")
    return value === null ? "Sin mínimo" : `${value} s`;
  return value === null ? "Ilimitados" : String(value);
}

function limitBullet(key: LimitKey, value: number | null): string {
  switch (key) {
    case "members":
      if (value === null) return "Miembros ilimitados";
      return value === 1 ? "1 miembro" : `${value} miembros`;
    case "sharedBoards":
      return value === null
        ? "Tableros compartidos ilimitados"
        : `${value} tableros compartidos`;
    case "invitedReaders":
      return value === null
        ? "Lectores invitados ilimitados"
        : `${value} lectores invitados`;
    case "minRefreshSeconds":
      return value === null
        ? "Actualización sin mínimo"
        : `Datos actualizados cada ${value} s`;
  }
}

const toggleButton = (on: boolean) =>
  `rounded-md px-5 py-2 text-sm font-semibold transition-colors ${on ? "bg-ink-1 text-page" : "text-ink-2 hover:text-ink-1"}`;

function PlanCard({
  offer,
  period,
  recommended,
  downloadHref,
}: {
  offer: TramaOffer;
  period: Period;
  recommended: boolean;
  downloadHref: string;
}) {
  const annual = period === "annual" && offer.annualPrice !== null;
  const price = annual ? offer.annualPrice : offer.monthlyPrice;
  const monthsPerYear =
    annual && offer.monthlyPrice
      ? Math.round((offer.annualPrice ?? 0) / offer.monthlyPrice)
      : null;
  const features = (Object.keys(FEATURE_LABELS) as FeatureKey[]).filter(
    (key) => offer.features[key],
  );

  return (
    <div
      className={`bg-surface relative flex flex-col rounded-2xl border p-6 sm:p-8 ${recommended ? "border-accent ring-accent ring-1" : "border-hairline"}`}
    >
      {recommended && (
        <span className="bg-accent absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-semibold text-white">
          Recomendado
        </span>
      )}
      <h3 className="text-ink-1 text-xl font-semibold">{offer.name}</h3>
      <p className="mt-4 flex items-baseline gap-1">
        <span className="text-ink-1 text-4xl font-semibold tracking-[-0.02em]">
          {price === null ? "—" : clp.format(price)}
        </span>
        <span className="text-ink-3 text-sm">{annual ? "/año" : "/mes"}</span>
      </p>
      <p className="text-ink-3 mt-1 min-h-5 text-sm">
        {period === "annual" && !annual && "Solo pago mensual"}
        {monthsPerYear !== null &&
          `Equivale a ${monthsPerYear} meses del plan mensual`}
      </p>
      <a
        href={downloadHref}
        className={`${recommended ? btnPrimary : btnSecondary} mt-6`}
      >
        Descargar Trama
      </a>
      <ul className="text-ink-2 mt-6 space-y-3 text-sm">
        {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((key) => (
          <li key={key} className="flex items-start gap-2">
            <Check className="text-accent mt-0.5" />
            {limitBullet(key, offer.limits[key])}
          </li>
        ))}
        {features.map((key) => (
          <li key={key} className="flex items-start gap-2">
            <Check className="text-accent mt-0.5" />
            {FEATURE_LABELS[key]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ComparisonTable({ offers }: { offers: TramaOffer[] }) {
  const cell = "border-hairline border-t px-4 py-3";
  const rowHeader = `${cell} bg-surface text-ink-2 sticky left-0 text-left font-normal`;
  return (
    <div className="border-hairline mt-12 overflow-x-auto rounded-2xl border">
      <table className="bg-surface w-full min-w-[420px] text-sm">
        <caption className="sr-only">Comparación de planes de Trama</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="bg-surface text-ink-3 sticky left-0 w-36 px-4 py-3 text-left text-xs font-semibold tracking-wide uppercase sm:w-auto"
            >
              Límites y funciones
            </th>
            {offers.map((offer) => (
              <th
                key={offer.code}
                scope="col"
                className="text-ink-1 px-4 py-3 text-center font-semibold"
              >
                {offer.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((key) => (
            <tr key={key}>
              <th scope="row" className={rowHeader}>
                {LIMIT_LABELS[key]}
              </th>
              {offers.map((offer) => (
                <td
                  key={offer.code}
                  className={`${cell} text-ink-1 text-center`}
                >
                  {limitValue(key, offer.limits[key])}
                </td>
              ))}
            </tr>
          ))}
          {(Object.keys(FEATURE_LABELS) as FeatureKey[]).map((key) => (
            <tr key={key}>
              <th scope="row" className={rowHeader}>
                {FEATURE_LABELS[key]}
              </th>
              {offers.map((offer) => (
                <td key={offer.code} className={`${cell} text-center`}>
                  {offer.features[key] ? (
                    <>
                      <Check className="text-accent mx-auto" />
                      <span className="sr-only">Incluido</span>
                    </>
                  ) : (
                    <>
                      <span className="text-ink-4" aria-hidden="true">
                        —
                      </span>
                      <span className="sr-only">No incluido</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TramaPricing({
  offers,
  downloadHref,
  contactHref,
}: {
  offers: TramaOffer[];
  downloadHref: string;
  contactHref: string;
}) {
  const [tab, setTab] = useState<Tab>("planes");
  const [period, setPeriod] = useState<Period>("monthly");
  const plans = offers.filter((offer) => offer.purchasable);

  const tabs: { id: Tab; label: string }[] = [
    { id: "planes", label: "Planes" },
    { id: "enterprise", label: "Enterprise" },
  ];

  return (
    <div>
      <div
        className="border-hairline flex gap-6 border-b"
        role="tablist"
        aria-label="Tipo de plan"
      >
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${tab === id ? "border-ink-1 text-ink-1" : "text-ink-3 hover:text-ink-1 border-transparent"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "planes" ? (
        <div
          id="panel-planes"
          role="tabpanel"
          aria-labelledby="tab-planes"
          className="pt-8"
        >
          <div className="flex justify-center">
            <fieldset className="border-hairline bg-surface inline-flex rounded-lg border p-1">
              <legend className="sr-only">Periodo de pago</legend>
              <button
                type="button"
                aria-pressed={period === "monthly"}
                onClick={() => setPeriod("monthly")}
                className={toggleButton(period === "monthly")}
              >
                Mensual
              </button>
              <button
                type="button"
                aria-pressed={period === "annual"}
                onClick={() => setPeriod("annual")}
                className={toggleButton(period === "annual")}
              >
                Anual
              </button>
            </fieldset>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {plans.map((offer) => (
              <PlanCard
                key={offer.code}
                offer={offer}
                period={period}
                recommended={offer.code === "PRO"}
                downloadHref={downloadHref}
              />
            ))}
          </div>

          <ComparisonTable offers={plans} />

          <p className="text-ink-3 mt-6 text-sm">
            Precios en pesos chilenos (CLP), IVA incluido.
          </p>
        </div>
      ) : (
        <div
          id="panel-enterprise"
          role="tabpanel"
          aria-labelledby="tab-enterprise"
          className="pt-8"
        >
          <div className="border-hairline bg-surface-2 max-w-3xl rounded-2xl border p-8 sm:p-10">
            <h2 className="text-ink-1 text-2xl font-semibold">
              Trama Enterprise
            </h2>
            <p className="text-ink-2 mt-4 leading-relaxed">
              Para organizaciones que necesitan inicio de sesión con SAML, pago
              con factura y soporte prioritario. Sin límite de miembros,
              tableros compartidos ni lectores invitados.
            </p>
            <p className="text-ink-2 mt-3 leading-relaxed">
              Escríbenos y preparamos una propuesta según el tamaño de tu
              organización.
            </p>
            <a href={contactHref} className={`${btnPrimary} mt-8`}>
              Contactar a ventas
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
