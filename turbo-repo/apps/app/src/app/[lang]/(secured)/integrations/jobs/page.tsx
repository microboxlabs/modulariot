import { getDictionary } from "@/features/i18n/i18n.service";
import { I18nRecord, ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { RouteGuard } from "@/features/auth/components/route-guard";
import JobConsolePageContent from "@/features/integration-jobs/components/job-console-page-content";

export default async function IntegrationJobsPage({ params }: ParamsWithLang) {
  const { lang } = await params;
  const [, dictionary] = await getDictionary(lang);
  const dict = (dictionary.pages as I18nRecord)?.integrationJobs as I18nRecord;

  return (
    <RouteGuard path="/integrations/jobs">
      {/* LayoutContent is overflow-hidden — pages own their scroll. */}
      <div className="flex h-full w-full flex-col overflow-y-auto bg-white dark:bg-gray-900">
        <JobConsolePageContent
          dict={dict ?? {}}
          rootDict={dictionary as unknown as I18nRecord}
        />
      </div>
    </RouteGuard>
  );
}
