"use client";

// El encabezado en Histórico, con la misma progresión que el resto de la
// app: Torre de control / Vista geográfica / Histórico de señales / AB1234.
// "Vista geográfica" vuelve: borra todos los filtros y sale de Histórico.
import { HiHome } from "react-icons/hi";
import { usePathname, useRouter } from "next/navigation";
import { HeaderBreadcrumb } from "@/features/layout/components/unified-header/header-page-actions-context";
import { useRouteCrumbs } from "@/features/layout/components/unified-header/secured-header";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useGeographicProfile } from "../../profiles/geographic-profile-context";

export default function HistoricBreadcrumb({
  dict,
  placa,
}: Readonly<{ dict: I18nRecord; placa: string }>) {
  const ruta = useRouteCrumbs(dict);
  const Icono = ruta.icon ?? HiHome;
  const router = useRouter();
  const pathname = usePathname();
  const { setActiveView } = useGeographicProfile();
  const [seccion, pagina] = ruta.path;

  const volver = () => {
    setActiveView(null);
    // la vista geográfica de base: sin patente, sin rango, sin nada
    router.replace(pathname, { scroll: false });
  };

  return (
    <HeaderBreadcrumb
      rootIcon={<Icono />}
      path={[
        { label: seccion },
        ...(pagina ? [{ label: pagina, onOpen: volver }] : []),
        { label: tr("geographic_view.historic.breadcrumb", dict) },
        ...(placa ? [{ label: placa }] : []),
      ]}
    />
  );
}
