"use client";

// La barra de Histórico, abajo del mapa: arriba, qué había en el instante
// bajo el cursor (o el reproducido); debajo, el gráfico de velocidad,
// síntomas y señal, que es la línea de reproducción, con su navegador.
// Play, velocidad y "seguir al camión" flotan aparte, sobre el mapa.
import { useMemo, useState } from "react";
import type { IconType } from "react-icons";
import {
  TbLayoutBottombar,
  TbLayoutBottombarExpand,
  TbPictureInPicture,
} from "react-icons/tb";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { type Hueco, type useReproduccion } from "./historic-playback";
import HistoricChart, {
  segmentosPorNivel,
  type CapasGrafico,
} from "./historic-chart";
import HistoricInfo, { infoEn } from "./historic-info";
import type { CasoDelRango } from "./use-casos-del-rango";

/**
 * Dónde va la línea de tiempo (para probar cuál queda mejor):
 * - flotante: una tarjeta centrada sobre el mapa
 * - ancho: a todo el ancho del mapa, abajo y con su margen, sobre él
 * - acoplada: debajo del mapa, fuera de él (el mapa se acorta)
 */
export type ModoLinea = "flotante" | "ancho" | "acoplada";

export const MODOS_LINEA: { modo: ModoLinea; icono: IconType }[] = [
  { modo: "flotante", icono: TbPictureInPicture },
  { modo: "ancho", icono: TbLayoutBottombar },
  { modo: "acoplada", icono: TbLayoutBottombarExpand },
];

const CAJA: Record<ModoLinea, string> = {
  flotante:
    "rounded-xl border border-gray-200 bg-white/95 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95",
  ancho:
    "rounded-xl border border-gray-200 bg-white/95 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95",
  acoplada:
    "border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800",
};

/** Velocidad, síntomas y sin señal: siempre todo. */
const TODAS_LAS_CAPAS: CapasGrafico = {
  velocidad: true,
  sintomas: true,
  sinSenal: true,
};

/**
 * Alto del gráfico (px): horas y navegador con su vista previa ocupan ~56 fijos, la
 * velocidad el resto; bajo, para no tapar el mapa.
 */
const ALTO_GRAFICO: Record<ModoLinea, number> = {
  flotante: 118,
  ancho: 128,
  acoplada: 138,
};

export default function HistoricTimeline({
  dict,
  pulsos,
  tiempos,
  huecos,
  casos,
  rangoDesde,
  rangoHasta,
  desde,
  hasta,
  reproduccion,
  onVentana,
  modo,
  onModo,
  resaltado,
  onMoverCabezal,
}: Readonly<{
  dict: I18nRecord;
  pulsos: HistoricSignal[];
  tiempos: number[];
  /** los huecos de todo el rango */
  huecos: Hueco[];
  /** los síntomas del vehículo en el rango */
  casos: CasoDelRango[];
  /** el rango pedido entero (ms): lo que abarca el gráfico */
  rangoDesde: number;
  rangoHasta: number;
  /** lo que se reproduce (ms): la ventana elegida, recortada a los pulsos */
  desde: number;
  hasta: number;
  reproduccion: ReturnType<typeof useReproduccion>;
  onVentana: (ventana: { desde: number; hasta: number }) => void;
  modo: ModoLinea;
  onModo: (modo: ModoLinea) => void;
  /** el caso bajo el mouse en el mapa, para marcarlo en el gráfico */
  resaltado?: CasoDelRango | null;
  /** se movió el cabezal desde el gráfico (clic o arrastre) */
  onMoverCabezal?: () => void;
}>) {
  const { t, setT, pausar } = reproduccion;
  // el instante bajo el cursor del gráfico (null fuera de él)
  const [cursor, setCursor] = useState<number | null>(null);
  const segmentos = useMemo(
    () => segmentosPorNivel(casos, rangoDesde, rangoHasta),
    [casos, rangoDesde, rangoHasta]
  );

  return (
    <div
      data-historic-timeline
      data-modo={modo}
      className={twMerge(
        "pointer-events-auto flex w-full flex-col gap-2 px-3 py-2",
        CAJA[modo]
      )}
    >
      <div className="flex items-start gap-3 text-xs text-gray-600 dark:text-gray-300">
        {/* qué había bajo el cursor (o, sin él, en la reproducción) */}
        <HistoricInfo
          dict={dict}
          info={infoEn(cursor ?? t, pulsos, tiempos, huecos, segmentos)}
          bajoCursor={cursor !== null}
        />
        {/* dónde va la línea de tiempo: flotante, a todo el ancho o acoplada */}
        <div
          role="group"
          aria-label={tr("geographic_view.historic.layout", dict)}
          className="ml-auto flex shrink-0 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
        >
          {MODOS_LINEA.map(({ modo: m, icono: Icono }) => (
            <button
              key={m}
              type="button"
              data-modo-linea={m}
              aria-pressed={modo === m}
              aria-label={trDynamic(
                `geographic_view.historic.layout_${m}`,
                dict
              )}
              title={trDynamic(`geographic_view.historic.layout_${m}`, dict)}
              onClick={() => onModo(m)}
              className={twMerge(
                "flex h-7 w-8 items-center justify-center transition-colors",
                modo === m
                  ? "bg-gray-200 text-gray-900 dark:bg-gray-600 dark:text-white"
                  : "text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
              )}
            >
              <Icono className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>
      {/* el gráfico es la línea de reproducción: clic o arrastre mueven el
          cabezal; su navegador recorta qué parte se ve y se reproduce */}
      <HistoricChart
        dict={dict}
        pulsos={pulsos}
        tiempos={tiempos}
        huecos={huecos}
        casos={casos}
        rangoDesde={rangoDesde}
        rangoHasta={rangoHasta}
        cabezal={t}
        onCabezal={(nuevo) => {
          pausar();
          setT(Math.min(Math.max(nuevo, desde), hasta));
          onMoverCabezal?.();
        }}
        onVentana={onVentana}
        onHover={setCursor}
        resaltado={resaltado}
        capas={TODAS_LAS_CAPAS}
        alto={ALTO_GRAFICO[modo]}
      />
    </div>
  );
}
