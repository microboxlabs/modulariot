import { getDictionary } from "@/features/i18n/i18n.service";
import { ParamsWithLang } from "@/features/i18n/i18n.service.types";
import ClientSymptoms from "../../../../features/symptoms/client-symptoms";
import { symptomsView } from "@/features/symptoms/model/symptoms-version";
import { RouteGuard } from "@/features/auth/components/route-guard";
import { guardPage } from "@/features/auth/access/server-access";
import { ACCESS_RULES } from "@/features/auth/access/access-rules";

export default async function SymptomsPage({ params }: ParamsWithLang) {
  await guardPage(ACCESS_RULES.controlTower, "/symptoms");
  const { lang } = await params;
  const [, dict] = await getDictionary(lang);
  return (
    <RouteGuard path="/symptoms">
      <div className="h-full w-full flex flex-col bg-white dark:bg-gray-900">
        {/* 
          The reason of why there is no padding here but in the individual elements inside, is because the
          animation of hiding the cards is not working if there is padding.
        */}
        <ClientSymptoms dict={dict} view={symptomsView()} />
      </div>
    </RouteGuard>
  );
}
