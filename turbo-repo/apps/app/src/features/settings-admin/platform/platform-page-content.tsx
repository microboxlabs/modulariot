"use client";

import { useCallback, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, Spinner } from "flowbite-react";
import {
  HiOutlineChartBar,
  HiOutlineChip,
  HiOutlineCreditCard,
  HiOutlineGlobeAlt,
  HiOutlineKey,
  HiOutlineMap,
  HiOutlinePhone,
  HiOutlinePhotograph,
  HiOutlineShare,
  HiOutlineTemplate,
  HiOutlineTruck,
  HiPlus,
  HiOutlineTicket,
  HiServer,
} from "react-icons/hi";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import MailTemplateEditor from "../mail-templates/mail-template-editor";
import BrandingSection from "./branding-section";
import HarnessPlanSection from "./harness-plan-section";
import ModelProvidersSection from "./model-providers-section";
import ModelUsageCard from "./model-usage-card";
import PlatformVehicleImagesSection from "./platform-vehicle-images-section";
import GeocodingPlanSection from "./geocoding-plan-section";
import GeocodingTenantsSection from "./geocoding-tenants-section";
import GeocodingTenantsToolbar from "./geocoding-tenants-toolbar";
import TelephonyPlanSection from "./telephony-plan-section";
import TelephonyTenantsSection from "./telephony-tenants-section";
import TelephonyTenantsToolbar from "./telephony-tenants-toolbar";
import {
  NO_TELEPHONY_FILTERS,
  type TelephonyFilters,
} from "./telephony-tenants-view";
import { DEFAULT_USAGE_SORT, type UsageSort } from "./usage-tenants-view";
import {
  DEFAULT_TENANT_SORT,
  NO_TENANT_FILTERS,
  type TenantFilters,
  type TenantSort,
} from "./geocoding-tenants-view";
import { monthOf } from "@/features/metered-usage/usage-view";
import DataSharingSection from "./data-sharing-section";
import PromoCodesSection from "./promo-codes-section";
import PlatformOwnersCard from "./platform-owners-card";
import PlatformSectionList, {
  type PlatformSectionEntry,
} from "./platform-section-list";
import { useIsPlatformOwner } from "./use-platform-membership";
import { platformSectionOf, type PlatformSection } from "./platform.types";

interface PlatformPageContentProps {
  /** `pages.userSettings` subtree. */
  readonly dict: I18nRecord;
  /** The whole dictionary; the filter badges translate their shared rows from it. */
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/**
 * Settings › Platform.
 *
 * Settings that belong to no organization: they span every tenant, so they sit
 * apart from the org-scoped pages rather than under a chosen organization.
 *
 * One page with a left-hand menu rather than a page per section, matching
 * Settings › Organizations. There are few enough platform settings that
 * spreading them across the sidebar would say more about the navigation than
 * about the product.
 *
 * The page is reachable by URL even though the navigation hides it from
 * non-owners, so it re-checks membership itself. The modulith refuses the
 * writes either way; this only decides whether to offer a surface that could
 * not work.
 */
export default function PlatformPageContent({
  dict,
  rootDict,
  lang,
}: PlatformPageContentProps) {
  const platformDict = (dict?.platform as I18nRecord) ?? {};
  const brandingDict = (platformDict?.branding as I18nRecord) ?? {};
  const superusersDict = (platformDict?.superusers as I18nRecord) ?? {};
  const modelsDict = (platformDict?.models as I18nRecord) ?? {};
  const vehicleImagesDict = (platformDict?.vehicleImages as I18nRecord) ?? {};
  const geocodingPlanDict = (platformDict?.geocodingPlan as I18nRecord) ?? {};
  const geocodingTenantsDict =
    (platformDict?.geocodingTenants as I18nRecord) ?? {};
  const telephonyPlanDict = (platformDict?.telephonyPlan as I18nRecord) ?? {};
  const telephonyTenantsDict =
    (platformDict?.telephonyTenants as I18nRecord) ?? {};
  const sharingDict = (platformDict?.sharing as I18nRecord) ?? {};
  const templatesDict = (dict?.mailTemplates as I18nRecord) ?? {};
  const planDict = (platformDict?.plan as I18nRecord) ?? {};
  const usageDict = (platformDict?.usage as I18nRecord) ?? {};
  const productsDict = (platformDict?.products as I18nRecord) ?? {};
  const promoCodesDict = (productsDict?.promoCodes as I18nRecord) ?? {};
  const breadcrumbDict = dict?.breadcrumb as I18nRecord;

  const { isPlatformOwner, isLoading } = useIsPlatformOwner();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = platformSectionOf(params);
  const setSelected = (next: PlatformSection) => {
    const query = new URLSearchParams(params.toString());
    if (next === "branding") query.delete("section");
    else query.set("section", next);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [tenantFilters, setTenantFilters] =
    useState<TenantFilters>(NO_TENANT_FILTERS);
  const [tenantSort, setTenantSort] = useState<TenantSort>(DEFAULT_TENANT_SORT);
  const [tenantMonth, setTenantMonth] = useState(() => monthOf(new Date()));
  const [assigning, setAssigning] = useState(false);
  const assignDone = useCallback(() => setAssigning(false), []);
  const onTenants = selected === "geocodingTenants";
  const [phoneFilters, setPhoneFilters] =
    useState<TelephonyFilters>(NO_TELEPHONY_FILTERS);
  const [phoneSort, setPhoneSort] = useState<UsageSort>(DEFAULT_USAGE_SORT);
  const [phoneMonth, setPhoneMonth] = useState(() => monthOf(new Date()));
  const [assigningMinutes, setAssigningMinutes] = useState(false);
  const assignMinutesDone = useCallback(() => setAssigningMinutes(false), []);
  const onPhoneTenants = selected === "telephonyTenants";

  const group = {
    brand: tr("groups.brand", platformDict),
    access: tr("groups.access", platformDict),
    ai: tr("groups.ai", platformDict),
    geocoding: tr("groups.geocoding", platformDict),
    telephony: tr("groups.telephony", platformDict),
    products: tr("groups.products", platformDict),
  };

  const sections: readonly PlatformSectionEntry[] = [
    {
      id: "branding",
      label: tr("title", brandingDict),
      description: tr("menuHint", brandingDict),
      icon: HiOutlinePhotograph,
      group: group.brand,
    },
    {
      id: "vehicleImages",
      label: tr("title", vehicleImagesDict),
      description: tr("menuHint", vehicleImagesDict),
      icon: HiOutlineTruck,
      group: group.brand,
    },
    {
      id: "templates",
      label: tr("title", templatesDict),
      description: tr("menuHint", templatesDict),
      icon: HiOutlineTemplate,
      group: group.brand,
    },
    {
      id: "superusers",
      label: tr("title", superusersDict),
      description: tr("menuHint", superusersDict),
      icon: HiOutlineKey,
      group: group.access,
    },
    {
      id: "sharing",
      label: tr("title", sharingDict),
      description: tr("menuHint", sharingDict),
      icon: HiOutlineShare,
      group: group.access,
    },
    {
      id: "models",
      label: tr("title", modelsDict),
      description: tr("menuHint", modelsDict),
      icon: HiOutlineChip,
      group: group.ai,
    },
    {
      id: "plan",
      label: tr("title", planDict),
      description: tr("menuHint", planDict),
      icon: HiOutlineCreditCard,
      group: group.ai,
    },
    {
      id: "usage",
      label: tr("title", usageDict),
      description: tr("menuHint", usageDict),
      icon: HiOutlineChartBar,
      group: group.ai,
    },
    {
      id: "geocodingTenants",
      label: tr("menuTitle", geocodingTenantsDict),
      description: tr("menuHint", geocodingTenantsDict),
      icon: HiOutlineGlobeAlt,
      group: group.geocoding,
    },
    {
      id: "geocodingPlan",
      label: tr("menuTitle", geocodingPlanDict),
      description: tr("menuHint", geocodingPlanDict),
      icon: HiOutlineMap,
      group: group.geocoding,
    },
    {
      id: "telephonyTenants",
      label: tr("menuTitle", telephonyTenantsDict),
      description: tr("menuHint", telephonyTenantsDict),
      icon: HiOutlinePhone,
      group: group.telephony,
    },
    {
      id: "telephonyPlan",
      label: tr("menuTitle", telephonyPlanDict),
      description: tr("menuHint", telephonyPlanDict),
      icon: HiOutlineCreditCard,
      group: group.telephony,
    },
    {
      id: "promoCodes",
      label: tr("menuTitle", promoCodesDict),
      description: tr("menuHint", promoCodesDict),
      icon: HiOutlineTicket,
      group: group.products,
    },
  ];

  const panels: Record<PlatformSection, ReactNode> = {
    branding: <BrandingSection dict={brandingDict} lang={lang} />,
    superusers: <PlatformOwnersCard dict={superusersDict} />,
    models: <ModelProvidersSection dict={modelsDict} />,
    vehicleImages: <PlatformVehicleImagesSection dict={vehicleImagesDict} />,
    geocodingPlan: <GeocodingPlanSection dict={geocodingPlanDict} />,
    geocodingTenants: (
      <GeocodingTenantsSection
        dict={geocodingTenantsDict}
        lang={lang}
        filters={tenantFilters}
        sort={tenantSort}
        month={tenantMonth}
        assigning={assigning}
        onAssignDone={assignDone}
      />
    ),
    telephonyPlan: <TelephonyPlanSection dict={telephonyPlanDict} />,
    telephonyTenants: (
      <TelephonyTenantsSection
        dict={telephonyTenantsDict}
        lang={lang}
        filters={phoneFilters}
        sort={phoneSort}
        month={phoneMonth}
        assigning={assigningMinutes}
        onAssignDone={assignMinutesDone}
      />
    ),
    sharing: <DataSharingSection dict={sharingDict} lang={lang} />,
    templates: (
      <MailTemplateEditor scope="platform" dict={templatesDict} lang={lang} />
    ),
    plan: <HarnessPlanSection dict={planDict} />,
    usage: <ModelUsageCard dict={usageDict} lang={lang} />,
    promoCodes: <PromoCodesSection dict={productsDict} lang={lang} />,
  };

  return (
    <SettingsPageShell
      breadcrumbDict={breadcrumbDict}
      lang={lang}
      path={["user", "settings", "platform"]}
      icon={HiServer}
      title={tr("title", platformDict)}
      description={tr("description", platformDict)}
      filters={
        (onTenants && (
          <GeocodingTenantsToolbar
            filters={tenantFilters}
            onFiltersChange={setTenantFilters}
            sort={tenantSort}
            onSortChange={setTenantSort}
            month={tenantMonth}
            onMonthChange={setTenantMonth}
            dict={geocodingTenantsDict}
            rootDict={rootDict}
            lang={lang}
          />
        )) ||
        (onPhoneTenants && (
          <TelephonyTenantsToolbar
            filters={phoneFilters}
            onFiltersChange={setPhoneFilters}
            sort={phoneSort}
            onSortChange={setPhoneSort}
            month={phoneMonth}
            onMonthChange={setPhoneMonth}
            dict={telephonyTenantsDict}
            rootDict={rootDict}
            lang={lang}
          />
        ))
      }
      actions={
        (onTenants && (
          <Button color="blue" size="sm" onClick={() => setAssigning(true)}>
            <HiPlus className="mr-1 h-4 w-4" />
            {tr("assign", geocodingTenantsDict)}
          </Button>
        )) ||
        (onPhoneTenants && (
          <Button
            color="blue"
            size="sm"
            onClick={() => setAssigningMinutes(true)}
          >
            <HiPlus className="mr-1 h-4 w-4" />
            {tr("assign", telephonyTenantsDict)}
          </Button>
        ))
      }
    >
      {isLoading && <Spinner size="md" />}

      {!isLoading && !isPlatformOwner && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <p className="font-medium">{tr("notOwnerTitle", platformDict)}</p>
          <p className="mt-1">{tr("notOwnerBody", platformDict)}</p>
        </div>
      )}

      {!isLoading && isPlatformOwner && (
        // Below md the menu and the detail stack and scroll together; from md each scrolls on its own.
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 max-md:overflow-y-auto md:grid-cols-[320px_1fr]">
          <PlatformSectionList
            sections={sections}
            selected={selected}
            onSelect={setSelected}
            dict={platformDict}
          />
          <div className="flex flex-col gap-4 pr-1 md:min-h-0 md:overflow-y-auto">
            {panels[selected]}
          </div>
        </div>
      )}
    </SettingsPageShell>
  );
}
