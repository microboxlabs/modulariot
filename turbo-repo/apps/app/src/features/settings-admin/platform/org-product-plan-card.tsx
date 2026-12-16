"use client";

import Link from "next/link";
import { Spinner } from "flowbite-react";
import { HiOutlineCreditCard } from "react-icons/hi";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  TRAMA_PRODUCT,
  useOrgProductPlan,
  type ProductPlan,
} from "./product-billing";

interface OrgProductPlanCardProps {
  readonly slug: string;
  /** A sub-account answers its parent's plan and cannot hold its own. */
  readonly parentSlug: string | null;
  /** `pages.userSettings.organizations` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

function formatDate(iso: string | null, lang: string): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-CL", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

interface PlanFactsProps {
  readonly plan: ProductPlan;
  readonly dict: I18nRecord;
  readonly lang: string;
}

function PlanFacts({ plan, dict, lang }: PlanFactsProps) {
  if (plan.status === "NONE") {
    return (
      <p className="mt-4 text-sm text-gray-700 dark:text-gray-300">
        {tr("none", dict)}
      </p>
    );
  }
  const facts = [
    {
      label: tr("offer", dict),
      value: plan.offer ? `${plan.offer.name} (${plan.offer.code})` : null,
    },
    {
      label: tr("status", dict),
      value: trDynamic(`statuses.${plan.status}`, dict),
    },
    {
      label: tr("source", dict),
      value: plan.source ? trDynamic(`sources.${plan.source}`, dict) : null,
    },
    {
      label: tr("validUntil", dict),
      value: formatDate(plan.validUntil, lang) ?? tr("noEnd", dict),
    },
  ];
  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt className="text-xs text-gray-500 dark:text-gray-400">
            {fact.label}
          </dt>
          <dd className="text-sm text-gray-900 dark:text-white">
            {fact.value ?? "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The organization's Trama plan, for a platform owner; Settings › Products assigns it. */
export default function OrgProductPlanCard({
  slug,
  parentSlug,
  dict: orgsDict,
  lang,
}: OrgProductPlanCardProps) {
  const dict = (orgsDict?.productPlan as I18nRecord) ?? {};
  const { plan, isLoading, error } = useOrgProductPlan(slug, TRAMA_PRODUCT);
  const manageSlug = parentSlug ?? slug;
  const manageHref = `/${lang}/users/settings/products/${TRAMA_PRODUCT}?section=subscribers&q=${encodeURIComponent(manageSlug)}`;

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HiOutlineCreditCard className="h-5 w-5 text-blue-500" />
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
            {tr("title", dict)}
          </h3>
        </div>
        <Link
          href={manageHref}
          className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          {tr("manage", dict)}
        </Link>
      </div>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {tr("description", dict)}
      </p>

      {isLoading && <Spinner size="sm" className="mt-4" />}
      {error && (
        <p className="mt-4 text-sm text-red-600 dark:text-red-400">
          {tr("loadError", dict)}
        </p>
      )}
      {plan && <PlanFacts plan={plan} dict={dict} lang={lang} />}

      <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
        {parentSlug === null
          ? tr("readOnlyHelp", dict)
          : tr("subAccount", dict, { parent: parentSlug })}
      </p>
    </section>
  );
}
