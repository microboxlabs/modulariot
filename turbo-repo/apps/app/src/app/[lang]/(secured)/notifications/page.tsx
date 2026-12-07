import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import { getDictionary } from "@/features/i18n/i18n.service";
import { I18nRecord, ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { HiHome } from "react-icons/hi";
import Notifications from "@/features/common/components/notification/notifications";

/*
{
  name: "Rodrigo Seguel",
  timeStamp: "2025-06-17T10:00:00.000Z",
  read: false,
  type: "",
  data: {
    
  }
},
*/

export default async function SymptomsPage({ params }: ParamsWithLang) {
  const { lang } = await params;
  const [, dict] = await getDictionary(lang);

  return (
    <div className="h-full w-full flex flex-col bg-white dark:bg-gray-900">
      <SectionHeader
        path={[
          "layout.secured.sidebar.home",
          "pages.integrationJobs.bell.title",
        ]}
        rootIcon={<HiHome />}
        breadcrumbDict={dict as I18nRecord}
      />
      {/* CONTENT */}
      <div className="max-w-screen-2xl mx-auto w-full pt-5">
        <Notifications lang={lang} />
      </div>
      {/* CONTENT */}
    </div>
  );
}
