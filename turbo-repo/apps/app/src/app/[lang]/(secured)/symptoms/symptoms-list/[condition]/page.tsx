import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import { I18nRecord, ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { getDictionary } from "@/features/i18n/i18n.service";
import { HiClipboardList } from "react-icons/hi";
import SymptomsIcuList from "@/features/symptoms/components/symptoms-list/symptoms-icu-list";

export default async function SymptomsList({
  params,
}: ParamsWithLang<{ condition: string }>) {
  const { lang, condition } = await params;
  const [, dict] = await getDictionary(lang);

  return (
    <div className="h-full w-full flex flex-col bg-white dark:bg-gray-900">
      <SectionHeader
        path={[
          "mission_control",
          {
            label: trDynamic("symptoms", dict["symptoms"] as I18nRecord),
            href: `/${lang}/symptoms`,
          },
          "symptoms-list",
        ]}
        rootIcon={<HiClipboardList />}
        breadcrumbDict={dict["symptoms"] as I18nRecord}
      />
      <div className="max-w-screen-2xl mx-auto w-full pt-5">
        <SymptomsIcuList condition={condition} dict={dict} lang={lang} />
      </div>
    </div>
  );
}
