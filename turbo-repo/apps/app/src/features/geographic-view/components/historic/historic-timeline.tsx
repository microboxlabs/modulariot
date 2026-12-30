"use client";

// La barra de Histórico, abajo del mapa: arriba, qué había en el instante
// bajo el cursor (o el reproducido); debajo, el gráfico de velocidad,
// síntomas y señal, que es la línea de reproducción, con su navegador.
// Play, velocidad y "seguir al camión" flotan aparte, sobre el mapa.
import { memo, useEffect, useMemo, useState } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { type Hueco, type useReproduccion } from "./historic-playback";
import HistoricChart, {
  segmentosPorNivel,
  type CapasGrafico,
} from "./historic-chart";
import HistoricInfo, { distanciaAcumulada, infoEn } from "./historic-info";
import type { CasoDelRango } from "./use-casos-del-rango";
import { viajeEn, viajesDelRango, type Viaje } from "./viajes-del-rango";

/** Debajo del mapa, fuera de él (el mapa se acorta). */
const CAJA =
  "border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800/50";

/** Velocidad, síntomas y sin señal: siempre todo. */
const TODAS_LAS_CAPAS: CapasGrafico = {
  velocidad: true,
  sintomas: true,
  sinSenal: true,
};

/**
 * Alto del gráfico (px): horas y navegador con su vista previa ocupan ~56 fijos, la
 * velocidad el resto.
 */
const ALTO_GRAFICO = 108;

function HistoricTimeline({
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
  resaltado,
  onMoverCabezal,
  onViajeActivo,
  soloViaje = false,
  onCursor,
  conViajes = true,
  cursorExterno = null,
  ventanaForzada = null,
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
  /** el caso bajo el mouse en el mapa, para marcarlo en el gráfico */
  resaltado?: CasoDelRango | null;
  /** se movió el cabezal desde el gráfico (clic o arrastre) */
  onMoverCabezal?: () => void;
  /** el viaje bajo el cursor del gráfico (null fuera de uno) */
  onViajeActivo?: (viaje: Viaje | null) => void;
  /** sin el cursor en el gráfico, enfocar el viaje del cabezal */
  soloViaje?: boolean;
  /** el instante bajo el cursor del gráfico (null fuera de él) */
  onCursor?: (t: number | null) => void;
  /** la franja de los viajes y su foco; sin ella, todo el rango es uno */
  conViajes?: boolean;
  /** un instante enfocado desde afuera: la información muestra ese momento */
  cursorExterno?: number | null;
  /** un lapso elegido desde afuera: el gráfico y la reproducción, solo él */
  ventanaForzada?: { desde: number; hasta: number } | null;
}>) {
  const { t, setT, pausar } = reproduccion;
  // el instante bajo el cursor del gráfico (null fuera de él)
  const [cursor, setCursor] = useState<number | null>(null);
  const segmentos = useMemo(
    () => segmentosPorNivel(casos, rangoDesde, rangoHasta),
    [casos, rangoDesde, rangoHasta]
  );

  const acumulado = useMemo(() => distanciaAcumulada(pulsos), [pulsos]);
  const viajes = useMemo(
    () => (conViajes ? viajesDelRango(pulsos, tiempos) : []),
    [conViajes, pulsos, tiempos]
  );
  const viajeActivo = viajeEn(viajes, cursor ?? (soloViaje ? t : null));
  const idActivo = viajeActivo ? `${viajeActivo.id}|${viajeActivo.i}` : null;
  useEffect(() => {
    onViajeActivo?.(viajeActivo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idActivo]);

  useEffect(() => {
    onCursor?.(cursor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor]);

  return (
    <div
      data-historic-timeline
      className={`pointer-events-auto flex w-full flex-col gap-2 px-3 py-2 ${CAJA}`}
    >
      <div className="flex items-start gap-3 text-xs text-gray-600 dark:text-gray-300">
        {/* qué había bajo el cursor (o, sin él, en la reproducción) */}
        <HistoricInfo
          dict={dict}
          info={infoEn(
            cursor ?? cursorExterno ?? t,
            pulsos,
            tiempos,
            huecos,
            segmentos,
            acumulado
          )}
          bajoCursor={cursor !== null || cursorExterno !== null}
        />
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
        viajes={viajes}
        viajeActivo={viajeActivo}
        alto={ALTO_GRAFICO}
        ventanaForzada={ventanaForzada}
      />
    </div>
  );
}

/**
 * La barra mientras se carga el recorrido: con las mismas cajas y alto que la
 * real, para que el mapa no cambie de tamaño cuando llega.
 */
export function HistoricTimelineSkeleton() {
  return (
    <div
      data-historic-timeline-skeleton
      aria-hidden
      className={`pointer-events-none flex w-full flex-col gap-2 px-3 py-2 ${CAJA}`}
    >
      <div className="flex items-start gap-3 text-xs">
        <div className="flex min-w-0 flex-1 animate-pulse items-center gap-4 overflow-hidden rounded-lg border border-gray-200 px-3 py-1 dark:border-gray-700">
          {["fecha", "velocidad", "distancia", "estado", "sintomas"].map(
            (campo) => (
              <div key={campo} className="flex min-w-0 flex-1 flex-col">
                <span className="text-[10px]">&nbsp;</span>
                <span className="flex h-5 items-center">
                  <span className="h-3 w-24 max-w-full rounded bg-gray-200 dark:bg-gray-700" />
                </span>
              </div>
            )
          )}
        </div>
      </div>
      <div
        style={{ height: ALTO_GRAFICO }}
        className="w-full animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700/50"
      />
    </div>
  );
}

/** Solo se redibuja si cambian sus datos o el cabezal (no al hacer zoom). */
export default memo(HistoricTimeline);
