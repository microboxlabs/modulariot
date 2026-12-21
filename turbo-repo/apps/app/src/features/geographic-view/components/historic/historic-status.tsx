"use client";

// El aviso de Histórico, arriba al centro del mapa: qué falta para buscar
// (patente y rango en la barra de filtros) o cómo va la búsqueda.
import { Spinner } from "flowbite-react";
import { MdHistory } from "react-icons/md";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  historicoListo,
  type HistoricQuery,
} from "../../profiles/geographic-profile-context";

export default function HistoricStatus({
  dict,
  historico,
  cargando,
  senales,
  error,
}: Readonly<{
  dict: I18nRecord;
  historico: HistoricQuery;
  cargando: boolean;
  senales: number;
  error: boolean;
}>) {
  const listo = historicoListo(historico);
  let texto: React.ReactNode;
  if (!listo) texto = tr("geographic_view.historic.filter_hint", dict);
  else if (cargando) texto = <Spinner size="sm" />;
  else if (error)
    texto = (
      <span className="text-red-500">
        {tr("signal_historic.signals_load_failed", dict)}
      </span>
    );
  else if (senales === 0)
    texto = tr("signal_historic.no_signals_in_range", dict);
  else
    texto = `${historico.placa} · ${senales} ${tr("geographic_view.historic.signals", dict)}`;

  return (
    <div
      data-historic-status
      aria-live="polite"
      className="pointer-events-auto flex items-center gap-2 rounded-full border border-gray-200 bg-white/95 px-3 py-1.5 text-xs text-gray-700 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95 dark:text-gray-200"
    >
      <MdHistory className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400" />
      {texto}
    </div>
  );
}
