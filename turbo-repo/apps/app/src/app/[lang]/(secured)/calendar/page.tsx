import { ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { CalendarLanding } from "@/features/calendar/components/calendar-landing/calendar-landing";
import { guardPage } from "@/features/auth/access/server-access";
import { ACCESS_RULES } from "@/features/auth/access/access-rules";

export default async function CalendarPage(props: ParamsWithLang) {
  await guardPage(ACCESS_RULES.calendar, "/calendar");
  const { lang } = await props.params;

  const session = await auth();
  if (!session) {
    redirect(`/${lang}/sign-in`);
  }

  return (
    <div className="h-full w-full flex flex-col">
      <div className="flex-1 overflow-auto max-w-screen-2xl mx-auto w-full">
        <CalendarLanding lang={lang} />
      </div>
    </div>
  );
}
