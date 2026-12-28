"use client";

import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import ClientMapStarter from "@/features/geographic-view/components/client-map-starter";
import { GeographicProfileProvider } from "@/features/geographic-view/profiles/geographic-profile-context";
import HistoricUrlSync from "@/features/geographic-view/profiles/historic-url-sync";

export default function GeographicViewShell({
  dict,
}: Readonly<{
  dict: I18nRecord;
}>) {
  return (
    <GeographicProfileProvider>
      {/* Histórico en la URL: un enlace lo abre y busca */}
      <HistoricUrlSync />
      <div className="flex h-full w-full flex-col">
        <div className="relative flex-1">
          <ClientMapStarter dict={dict} />
        </div>
      </div>
    </GeographicProfileProvider>
  );
}
