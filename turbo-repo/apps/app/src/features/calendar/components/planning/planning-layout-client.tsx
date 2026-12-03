"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { HiCalendar } from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import { useCalendars } from "@/features/common/providers/client-api.provider";
import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import type { I18nDictionary } from "@/features/i18n/i18n.service.types";
import {
  PlanningSelectionProvider,
  usePlanningSelection,
} from "./planning-selection-context";
import { CalendarSearchProvider } from "./calendar-search-context";
import { PlanningSidebarClient } from "./planning-sidebar-client";

interface PlanningLayoutClientProps {
  readonly dict: I18nDictionary;
  readonly header: ReactNode;
  readonly calendar: ReactNode;
  readonly calendarId?: string;
}

/** "Calendario / <the calendar's name>", with the calendar list as the way back. */
function PlanningBreadcrumb({
  dict,
  calendarId,
}: Readonly<Pick<PlanningLayoutClientProps, "dict" | "calendarId">>) {
  const { lang } = useParams<{ lang: string }>();
  const { calendars, isLoading } = useCalendars();
  const { sidebar } = dict.layout.secured;
  const name = calendars.find((c) => c.id === calendarId)?.name;
  return (
    <SectionHeader
      path={[
        { label: sidebar.calendar, href: `/${lang}/calendar` },
        { label: name ?? sidebar.planning },
      ]}
      rootIcon={<HiCalendar />}
      breadcrumbLoading={Boolean(calendarId) && isLoading}
    />
  );
}

/**
 * Inner layout component that can access the selection context
 */
function PlanningLayoutInner({
  dict,
  header,
  calendar,
}: Readonly<Omit<PlanningLayoutClientProps, "lang">>) {
  const { isSidebarOpen } = usePlanningSelection();

  return (
    <div className="flex flex-col h-full w-full">
      {/* Header */}
      {header}

      {/* Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Main Area - Calendar */}
        <div className="h-full w-full bg-white dark:bg-gray-800 p-4 overflow-auto">
          {calendar}
        </div>

        {/* Right Sidebar - Form (animated) */}
        <div
          className={twMerge(
            "hidden lg:block shrink-0 overflow-hidden transition-all duration-300 ease-in-out",
            isSidebarOpen ? "w-80" : "w-0"
          )}
        >
          <div className="w-full h-full">
            <PlanningSidebarClient dict={dict} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Client-side layout wrapper that provides selection context
 * for communication between calendar and sidebar
 */
export function PlanningLayoutClient({
  dict,
  header,
  calendar,
  calendarId,
}: PlanningLayoutClientProps) {
  return (
    <PlanningSelectionProvider calendarId={calendarId} dict={dict}>
      <PlanningBreadcrumb dict={dict} calendarId={calendarId} />
      {/* Inside the selection provider: the search feeds its matches into that
          context's highlight channel, and both the header and the grid read it. */}
      <CalendarSearchProvider>
        <PlanningLayoutInner dict={dict} header={header} calendar={calendar} />
      </CalendarSearchProvider>
    </PlanningSelectionProvider>
  );
}
