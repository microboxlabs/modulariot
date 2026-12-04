import "server-only";
import { getDictionary } from "@/features/i18n/i18n.service";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { RouteGuard } from "@/features/auth/components/route-guard";
import ProductDetailContent from "@/features/settings-admin/products/product-detail-content";

/** Settings › Products › one product: summary, plans and prices, promotions, subscribers. */
export default async function ProductSettingsPage({
  params,
}: Readonly<{ params: Promise<{ lang: string; product: string }> }>) {
  const { lang, product } = await params;
  const [, dictionary] = await getDictionary(lang);
  const userSettings = (dictionary.pages as I18nRecord)
    ?.userSettings as I18nRecord;

  return (
    <RouteGuard path="/users/settings/products">
      <ProductDetailContent
        product={decodeURIComponent(product)}
        dict={userSettings}
        rootDict={dictionary as unknown as I18nRecord}
        lang={lang}
      />
    </RouteGuard>
  );
}
