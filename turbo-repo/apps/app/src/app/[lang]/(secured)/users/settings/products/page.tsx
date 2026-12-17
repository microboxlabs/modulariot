import "server-only";
import { getDictionary } from "@/features/i18n/i18n.service";
import { I18nRecord, ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { RouteGuard } from "@/features/auth/components/route-guard";
import ProductsPageContent from "@/features/settings-admin/products/products-page-content";

/** Settings › Products: the platform's products, for platform owners. */
export default async function ProductsSettingsPage({ params }: ParamsWithLang) {
  const { lang } = await params;
  const [, dictionary] = await getDictionary(lang);
  const userSettings = (dictionary.pages as I18nRecord)
    ?.userSettings as I18nRecord;

  return (
    <RouteGuard path="/users/settings/products">
      <ProductsPageContent
        dict={userSettings}
        rootDict={dictionary as unknown as I18nRecord}
        lang={lang}
      />
    </RouteGuard>
  );
}
