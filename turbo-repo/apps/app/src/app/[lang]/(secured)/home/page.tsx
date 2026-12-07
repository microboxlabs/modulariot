import { ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { DashboardLanding } from "@/features/dashboard/components/dashboard-landing/dashboard-landing";
import { guardPage } from "@/features/auth/access/server-access";
import { ACCESS_RULES } from "@/features/auth/access/access-rules";
import { requireDashboards } from "@/features/layout/services/dashboard-guard";

export default async function HomePage(props: ParamsWithLang) {
  requireDashboards("legacy");
  await guardPage(ACCESS_RULES.dashboards, "/home");
  const { lang } = await props.params;

  const session = await auth();
  if (!session) {
    redirect(`/${lang}/sign-in`);
  }

  return (
    <div className="h-full w-full overflow-y-auto flex flex-col">
      <div className="flex-1 max-w-screen-2xl mx-auto w-full">
        <DashboardLanding lang={lang} />
      </div>
    </div>
  );
}
