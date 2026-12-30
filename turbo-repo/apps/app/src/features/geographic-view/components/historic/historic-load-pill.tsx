"use client";

// Cómo va la búsqueda de Histórico, arriba al centro del mapa: cargando (con
// cuántas señales van), sin señales en el rango o el error con "Reintentar".
// Con el recorrido listo, lo mismo para sus síntomas; con todo listo, nada.
import { Spinner } from "flowbite-react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";

export type CargaHistorico = {
  /** los pulsos: cargando, error y volver a pedirlos */
  cargando: boolean;
  error: boolean;
  reintentar: () => void;
  /** los síntomas del rango, que se piden aparte */
  sintomas: {
    cargando: boolean;
    error: boolean;
    reintentando: boolean;
    reintentar: () => void;
  };
};

export default function HistoricLoadPill({
  dict,
  placa,
  senales,
  carga,
}: Readonly<{
  dict: I18nRecord;
  placa: string;
  /** cuántas señales han llegado */
  senales: number;
  carga: CargaHistorico;
}>) {
  const { sintomas } = carga;
  let texto: string;
  let girando = false;
  let reintentar: (() => void) | null = null;
  if (carga.cargando) {
    girando = true;
    texto =
      senales > 0
        ? `${senales.toLocaleString()} ${tr("geographic_view.historic.signals", dict)}…`
        : `${tr("geographic_view.historic.loading", dict)} ${placa.trim()}…`;
  } else if (carga.error) {
    texto = tr("signal_historic.signals_load_failed", dict);
    reintentar = carga.reintentar;
  } else if (senales === 0) {
    texto = tr("signal_historic.no_signals_in_range", dict);
  } else if (sintomas.error) {
    texto = tr("geographic_view.historic.symptoms_load_failed", dict);
    girando = sintomas.reintentando;
    reintentar = sintomas.reintentar;
  } else if (sintomas.cargando) {
    girando = true;
    texto = tr("geographic_view.historic.loading_symptoms", dict);
  } else return null;

  return (
    <div
      data-historic-load
      aria-live="polite"
      className="flex items-center gap-2 whitespace-nowrap rounded-full border border-gray-200 bg-white/95 px-3 py-1.5 text-xs text-gray-900 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95 dark:text-gray-100"
    >
      {girando && <Spinner size="xs" />}
      <span
        className={reintentar ? "text-red-600 dark:text-red-400" : undefined}
      >
        {texto}
      </span>
      {reintentar && (
        <button
          type="button"
          onClick={reintentar}
          disabled={girando}
          className="pointer-events-auto font-semibold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
        >
          {tr("geographic_view.historic.retry", dict)}
        </button>
      )}
    </div>
  );
}
