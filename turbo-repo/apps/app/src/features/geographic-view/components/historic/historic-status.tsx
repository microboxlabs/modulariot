"use client";

// Histórico guía la búsqueda desde la barra de filtros: abre la patente y
// luego el rango, con el paso al pie de cada panel. Con los dos puestos, el
// resultado se muestra junto al breadcrumb del header (cómo va la búsqueda y
// sus errores, sobre el mapa: historic-load-pill).
import { useEffect } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { pedirAbrirFiltro } from "@/features/layout/components/secured-navbar/searchbar/abrir-filtro";
import { HeaderBreadcrumbAddon } from "@/features/layout/components/unified-header/header-page-actions-context";
import { headerCountClass } from "@/features/layout/components/unified-header/header-count";
import {
  historicoListo,
  type HistoricQuery,
} from "../../profiles/geographic-profile-context";
import { km } from "./historic-info";

type Paso = "licensePlate" | "date_range";

export default function HistoricStatus({
  dict,
  historico,
  cargando,
  senales,
  metros = 0,
  error,
}: Readonly<{
  dict: I18nRecord;
  historico: HistoricQuery;
  cargando: boolean;
  senales: number;
  /** la distancia recorrida en el rango (metros) */
  metros?: number;
  error: boolean;
}>) {
  const listo = historicoListo(historico);
  let paso: Paso | null = null;
  if (!historico.placa.trim()) paso = "licensePlate";
  else if (!listo) paso = "date_range";

  const aviso = paso
    ? {
        n: paso === "licensePlate" ? 1 : 2,
        total: 2,
        texto: tr(
          paso === "licensePlate"
            ? "geographic_view.historic.guide_plate"
            : "geographic_view.historic.guide_range",
          dict
        ),
      }
    : null;
  const avisoClave = aviso ? `${aviso.n}|${aviso.texto}` : null;

  // abre el filtro que toca apenas toca; sin paso, retira el pedido
  useEffect(() => {
    const t = setTimeout(
      () => pedirAbrirFiltro(paso && aviso ? { key: paso, aviso } : null),
      0
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, avisoClave]);
  // salir de Histórico cierra lo que se abrió
  useEffect(() => () => pedirAbrirFiltro(null), []);

  if (paso || cargando || error || senales === 0) return null;

  return (
    <HeaderBreadcrumbAddon>
      <span
        data-historic-status
        aria-live="polite"
        className={headerCountClass}
      >
        {senales} {tr("geographic_view.historic.signals", dict)} · {km(metros)}
      </span>
    </HeaderBreadcrumbAddon>
  );
}
