import { Suspense } from "react";
import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { getDictionary } from "@/features/i18n/i18n.service";
import { HiClipboardList } from "react-icons/hi";
import GeneralMap from "@/features/symptoms/components/map-view/prototype/prototype-general-map";
import { RuntimeConfigReady } from "@/features/runtime-config/runtime-config-context";
import { tripIdOf } from "@/features/symptoms/model/treatment-link";

interface MapViewParams {
  params: Promise<{
    lang: string;
    id: string;
  }>;
  searchParams: Promise<{
      tripId?: string;
      assetId?: string;
    }>;
}

export default async function SymptomList({
  params,
  searchParams,
}: MapViewParams) {
  const { lang, id } = await params;
  const [, dict] = await getDictionary(lang);
  // Get tripId from query parameters if available
  const searchParamsResult = await searchParams;
  const tripId = tripIdOf(searchParamsResult?.tripId);

  const assetId = searchParamsResult?.assetId as string;
  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-gray-900">
      <SectionHeader
        path={[
          "mission_control",
          {
            label: trDynamic("symptoms", dict["symptoms"] as I18nRecord),
            href: `/${lang}/symptoms`,
          },
          "map-view",
        ]}
        rootIcon={<HiClipboardList />}
        breadcrumbDict={dict["symptoms"] as I18nRecord}
      />
      {/* GeneralMap persists the open panel/menu to the URL via
          useSearchParams, which requires a Suspense boundary. It waits for
          the runtime config, which holds the symptoms prototype flags. */}
      <Suspense fallback={null}>
        <RuntimeConfigReady>
          <GeneralMap dict={dict} id={id as string} tripId={tripId} assetId={assetId} />
        </RuntimeConfigReady>
      </Suspense>
    </div>
  );
}
