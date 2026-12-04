"use client";

import { useState } from "react";
import { Button, Label, Select, Spinner, TextInput } from "flowbite-react";
import { HiOutlineCreditCard } from "react-icons/hi";
import { toast } from "sonner";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  toSetPlanRequest,
  utcDate,
  type PlanDraft,
  type PlanDraftError,
} from "./product-billing-form";
import {
  MANUAL_PLAN_SOURCES,
  refusalText,
  TRAMA_PRODUCT,
  useOrgProductPlan,
  useProductOffers,
  type ManualPlanSource,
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

const EMPTY_DRAFT: PlanDraft = { offer: "", source: "MANUAL", validUntil: "" };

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

/** The organization's Trama plan, for a platform owner, and the form that sets a manual one. */
export default function OrgProductPlanCard(props: OrgProductPlanCardProps) {
  return <OrgProductPlanSession key={props.slug} {...props} />;
}

function OrgProductPlanSession({
  slug,
  parentSlug,
  dict: orgsDict,
  lang,
}: OrgProductPlanCardProps) {
  const dict = (orgsDict?.productPlan as I18nRecord) ?? {};
  const { plan, isLoading, error, save } = useOrgProductPlan(
    slug,
    TRAMA_PRODUCT
  );
  const { offers, error: offersError } = useProductOffers(TRAMA_PRODUCT);
  const [draft, setDraft] = useState<PlanDraft>(EMPTY_DRAFT);
  const [problem, setProblem] = useState<PlanDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const submit = async () => {
    const result = toSetPlanRequest(draft, utcDate(new Date()));
    setRefusal(null);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setIsSaving(true);
    try {
      await save(result.value);
      setDraft(EMPTY_DRAFT);
      toast.success(tr("saved", dict));
    } catch (err) {
      setRefusal(refusalText(err, tr("saveError", dict)));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center gap-2">
        <HiOutlineCreditCard className="h-5 w-5 text-blue-500" />
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
          {tr("title", dict)}
        </h3>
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

      {parentSlug === null ? (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor={`plan-offer-${slug}`}>{tr("offer", dict)}</Label>
              <Select
                id={`plan-offer-${slug}`}
                value={draft.offer}
                disabled={isSaving}
                onChange={(e) => setDraft({ ...draft, offer: e.target.value })}
              >
                <option value="">{tr("chooseOffer", dict)}</option>
                {offers.map((offer) => (
                  <option key={offer.code} value={offer.code}>
                    {offer.name} ({offer.code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`plan-source-${slug}`}>
                {tr("source", dict)}
              </Label>
              <Select
                id={`plan-source-${slug}`}
                value={draft.source}
                disabled={isSaving}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    source: e.target.value as ManualPlanSource,
                  })
                }
              >
                {MANUAL_PLAN_SOURCES.map((source) => (
                  <option key={source} value={source}>
                    {trDynamic(`sources.${source}`, dict)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`plan-until-${slug}`}>
                {tr("validUntil", dict)}
              </Label>
              <TextInput
                id={`plan-until-${slug}`}
                type="date"
                value={draft.validUntil}
                disabled={isSaving}
                onChange={(e) =>
                  setDraft({ ...draft, validUntil: e.target.value })
                }
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            {tr("formHelp", dict)}
          </p>
          {offersError && (
            <p className="mt-3 text-sm text-red-600 dark:text-red-400">
              {tr("offersLoadError", dict)}
            </p>
          )}
          {problem && (
            <p className="mt-3 text-sm text-red-600 dark:text-red-400">
              {trDynamic(`errors.${problem}`, dict)}
            </p>
          )}
          {refusal && (
            <p
              role="alert"
              className="mt-3 text-sm text-red-600 dark:text-red-400"
            >
              {refusal}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <Button
              size="sm"
              color="blue"
              disabled={isSaving}
              onClick={() => void submit()}
            >
              {isSaving ? tr("saving", dict) : tr("save", dict)}
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-gray-700 dark:text-gray-300">
          {tr("subAccount", dict, { parent: parentSlug })}
        </p>
      )}
    </section>
  );
}
