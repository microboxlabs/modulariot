import React from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { SidebarProvider } from "@/features/sidebar/context/sidebar-context";
import { LayoutContent } from "@/features/layout/components/layout-content";
import type { PropsWithChildren } from "react";
import { SecuredHeader } from "./unified-header/secured-header";
import { HeaderPageActionsProvider } from "./unified-header/header-page-actions-context";
import { getDictionary } from "@/features/i18n/i18n.service";
import { I18nRecord, ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { buildNavBarMessages, isHarnessUiEnabled } from "../utils/utils";
import { SecuredSidebar } from "./secured-sidebar/secured-sidebar";
import FooterSecuredLayout from "./footer-secured/footer-secured";
import SseListener from "@/features/sse/components/sse-listener/sse-listener";
import { RuntimeConfigProvider } from "@/features/runtime-config/runtime-config-context";
import { KioskShell } from "./kiosk-shell";
import { NoOrganizationGate } from "@/features/settings-admin/team/no-organization-gate";
import { getDomainBranding } from "@/features/branding/domain-branding.service";
import { isEcmConfigured } from "@/features/common/providers/alfresco-api/ecm-config";
import { SectionFilterBar } from "./secured-navbar/section-filter-bar-controller";
import { ScopedCallSessionProvider } from "@/features/symptoms/components/map-view/prototype/call-center/call-session";
import IncomingWhatsAppCalls from "@/features/symptoms/components/map-view/prototype/call-center/incoming-whatsapp-calls";
import CallBar from "@/features/symptoms/components/map-view/prototype/call-center/call-bar";

const isHarnessSettingsEnabled = process.env.ENABLE_HARNESS_SETTINGS === "true";
const isDashboardServerEnabled = process.env.ENABLE_DASHBOARD_SERVER === "true";

export default async function SecuredLayout({
  children,
  params,
}: PropsWithChildren<ParamsWithLang>) {
  const { lang } = await params;
  const [dict, dictionary] = await getDictionary(lang);
  const navBarMessages = buildNavBarMessages({ messages: dict });
  const session = await auth();
  // No session (signed out, or an OAuth sign-in denied by the email-domain
  // allowlist): redirect to sign-in instead of dereferencing a null session
  // below, which would throw and crash the whole secured render.
  if (!session?.user) {
    redirect(`/${lang}/sign-in`);
  }
  // Coordinador runs with Alfresco and carries the client's logo; ModularIoT
  // runs without it and always shows the owl.
  const isClientBranded = isEcmConfigured();
  const branding = isClientBranded ? await getDomainBranding() : null;
  // When false/unset, SpotlightSearch isn't rendered at all below, which
  // also removes its Cmd+K listener — there's no client-side toggle to
  // bypass. Also gates the harness-chat toggle in SecuredHeader.
  const isSeachEnabled = isHarnessUiEnabled();
  return (
    <RuntimeConfigProvider>
      <SidebarProvider>
        {/* Keep the call above wrappers that can change with navigation. */}
        <ScopedCallSessionProvider userId={session.user.id}>
          <KioskShell>
            <HeaderPageActionsProvider>
              <CallBar dict={dictionary as I18nRecord} />
              <IncomingWhatsAppCalls dict={dictionary as I18nRecord} />
              <SseListener
                dictionary={dictionary}
                tenantId={session.user.email}
              />
              <SecuredHeader
                messages={navBarMessages}
                dict={dictionary as I18nRecord}
                isClientBranded={isClientBranded}
                initialOrgLogo={branding?.logoUrl}
                initialOrgLogoDark={branding?.logoUrlDark}
                isSeachEnabled={isSeachEnabled}
                isHarnessSettingsEnabled={isHarnessSettingsEnabled}
                isDashboardServerEnabled={isDashboardServerEnabled}
              />
              <div
                data-testid="content-with-sidebar"
                className="mt-(--secured-header-height,3.5rem) mb-12 flex items-start flex-1 overflow-hidden overscroll-none"
              >
                <SecuredSidebar
                  dict={
                    ((dictionary.layout as I18nRecord)?.secured as I18nRecord)
                      ?.sidebar as I18nRecord
                  }
                  isHarnessSettingsEnabled={isHarnessSettingsEnabled}
                  isDashboardServerEnabled={isDashboardServerEnabled}
                />
                <div className="flex flex-col w-full h-full min-h-0">
                  <div className="bg-white dark:bg-gray-800/50">
                    <SectionFilterBar dict={dictionary} />
                  </div>
                  <LayoutContent dict={dictionary as I18nRecord}>
                    {/* With Alfresco, users outside every organization still use
                      the Alfresco pages, so the gate applies only without it. */}
                    {isEcmConfigured() ? (
                      children
                    ) : (
                      <NoOrganizationGate
                        d={
                          (
                            (dictionary.pages as I18nRecord)
                              ?.userSettings as I18nRecord
                          )?.team as I18nRecord
                        }
                      >
                        {children}
                      </NoOrganizationGate>
                    )}
                  </LayoutContent>
                </div>
              </div>
              <FooterSecuredLayout messages={dict} />
            </HeaderPageActionsProvider>
          </KioskShell>
        </ScopedCallSessionProvider>
      </SidebarProvider>
    </RuntimeConfigProvider>
  );
}
