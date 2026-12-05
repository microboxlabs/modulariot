"use client";

import { useState } from "react";
import { Label, Select, TextInput } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import OrgSearchPicker from "../platform/org-search-picker";
import { useTopLevelOrgs } from "./code-modals";
import { refusalText, setOrganizationPlan } from "./products-api";
import {
  toSetPlan,
  type PlanDraft,
  type PlanDraftError,
} from "./products-form";
import {
  MANUAL_PLAN_SOURCES,
  type ManualPlanSource,
  type Offer,
  type OrganizationRef,
} from "./products.types";
import { ErrorText, todayUtc, planText } from "./products-ui";

interface PlanModalProps {
  readonly show: boolean;
  readonly product: string;
  /** The organization the plan is for; null lets the owner pick one. */
  readonly organization: OrganizationRef | null;
  readonly offers: readonly Offer[];
  readonly onClose: () => void;
  readonly onSaved: () => void;
  /** `products.subscriber` subtree. */
  readonly dict: I18nRecord;
  /** `products.subscribers` subtree, for the source names. */
  readonly subscribersDict: I18nRecord;
}

/** Give an organization a manual or promotional plan of the product. */
export default function PlanModal(props: PlanModalProps) {
  if (!props.show) return null;
  return <PlanForm key={props.organization?.slug ?? "pick"} {...props} />;
}

type Problem = PlanDraftError | "organization";

function PlanForm({
  product,
  organization,
  offers,
  onClose,
  onSaved,
  dict: subscriberDict,
  subscribersDict,
}: PlanModalProps) {
  const dict = (subscriberDict?.planForm as I18nRecord) ?? {};
  const orgs = useTopLevelOrgs();
  const [slug, setSlug] = useState(organization?.slug ?? "");
  const [draft, setDraft] = useState<PlanDraft>({
    offer: "",
    source: "MANUAL",
    validUntil: "",
  });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setRefusal(null);
    if (!slug) {
      setProblem("organization");
      return;
    }
    const result = toSetPlan(draft, todayUtc());
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await setOrganizationPlan(slug, product, result.value);
      const name =
        organization?.name ??
        orgs.find((org) => org.slug === slug)?.displayName ??
        slug;
      toast.success(tr("saved", dict, { org: name }));
      onSaved();
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      aboveDrawer
      isOpen
      onClose={onClose}
      title={tr("title", dict)}
      subtitle={
        organization ? `${organization.name} (${organization.slug})` : undefined
      }
      submitLabel={tr("save", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="2xl"
    >
      <div className="flex flex-col gap-4">
        {!organization && (
          <div>
            <Label htmlFor="plan-org">{tr("organization", dict)}</Label>
            <OrgSearchPicker
              id="plan-org"
              orgs={orgs}
              value={slug}
              onChange={setSlug}
              placeholder={tr("chooseOrganization", dict)}
              noMatches={tr("noMatches", dict)}
              refine={(hidden) => tr("refine", dict, { count: String(hidden) })}
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <Label htmlFor="plan-offer">{tr("offer", dict)}</Label>
            <Select
              id="plan-offer"
              value={draft.offer}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, offer: e.target.value })}
            >
              <option value="">{tr("chooseOffer", dict)}</option>
              {offers
                .filter(
                  (offer) => !offer.archived || offer.code === draft.offer
                )
                .map((offer) => (
                  <option key={offer.code} value={offer.code}>
                    {planText(offer.name, offer.code)}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="plan-source">{tr("source", dict)}</Label>
            <Select
              id="plan-source"
              value={draft.source}
              disabled={saving}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  source: e.target.value as ManualPlanSource,
                })
              }
            >
              {MANUAL_PLAN_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {trDynamic(`sources.${source}`, subscribersDict)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="plan-until">{tr("validUntil", dict)}</Label>
            <TextInput
              id="plan-until"
              type="date"
              value={draft.validUntil}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, validUntil: e.target.value })
              }
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {tr("help", dict)}
        </p>
        {problem && (
          <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
