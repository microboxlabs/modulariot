"use client";

// Los controles de la reproducción de Histórico, flotando sobre el mapa
// encima de la barra: play/pausa, la velocidad y "seguir al camión".
import { HiPause, HiPlay } from "react-icons/hi";
import { Tooltip } from "flowbite-react";
import { HiDownload } from "react-icons/hi";
import { MdAltRoute, MdGpsFixed, MdGpsNotFixed } from "react-icons/md";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { VELOCIDADES, type useReproduccion } from "./historic-playback";

const PILDORA =
  "pointer-events-auto flex items-center gap-2 rounded-full border border-gray-200 bg-white/95 p-1 text-xs text-gray-600 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95 dark:text-gray-300";

export default function HistoricPlayControls({
  dict,
  reproduccion,
  seguir,
  suspendido = false,
  onSeguir,
  soloViaje,
  onSoloViaje,
  onDescargarCsv,
}: Readonly<{
  dict: I18nRecord;
  reproduccion: ReturnType<typeof useReproduccion>;
  /** la cámara sigue al camión en cada cambio de posición */
  seguir: boolean;
  /** prendido pero en pausa: se arrastró el mapa; play lo retoma */
  suspendido?: boolean;
  onSeguir: (seguir: boolean) => void;
  /** solo el viaje del cabezal: los demás, atenuados y sin flechas */
  soloViaje: boolean;
  onSoloViaje: (solo: boolean) => void;
  /** baja en CSV las señales de lo que se ve; sin él, el botón no va */
  onDescargarCsv?: () => void;
}>) {
  const { reproduciendo, alternar, velocidad, setVelocidad } = reproduccion;
  return (
    <div data-historic-controls className={PILDORA}>
      <button
        type="button"
        data-historic-play
        aria-label={
          reproduciendo
            ? tr("geographic_view.historic.pause", dict)
            : tr("geographic_view.historic.play", dict)
        }
        onClick={alternar}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
      >
        {reproduciendo ? (
          <HiPause className="h-4 w-4" />
        ) : (
          <HiPlay className="h-4 w-4" />
        )}
      </button>
      {/* velocidad: segundos del recorrido por segundo real */}
      <div
        role="group"
        aria-label={tr("geographic_view.historic.playback_speed", dict)}
        className="flex overflow-hidden rounded-full"
      >
        {VELOCIDADES.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={velocidad === v}
            onClick={() => setVelocidad(v)}
            className={twMerge(
              "px-2 py-1 tabular-nums transition-colors",
              velocidad === v
                ? "rounded-full bg-gray-200 font-semibold text-gray-900 dark:bg-gray-600 dark:text-white"
                : "rounded-full hover:bg-gray-100 dark:hover:bg-gray-700"
            )}
          >
            {v}×
          </button>
        ))}
      </div>
      <span aria-hidden className="h-5 w-px bg-gray-200 dark:bg-gray-700" />
      {/* solo el viaje en el que está el camión (el del cabezal) */}
      <button
        type="button"
        data-historic-trip-only
        aria-pressed={soloViaje}
        onClick={() => onSoloViaje(!soloViaje)}
        className={twMerge(
          "flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 transition-colors",
          soloViaje
            ? "bg-blue-600 text-white hover:bg-blue-700"
            : "hover:bg-gray-100 dark:hover:bg-gray-700"
        )}
      >
        <MdAltRoute className="h-4 w-4" />
        {tr("geographic_view.historic.trip_only", dict)}
      </button>
      {/* seguir al camión: apagado de entrada (el mapa no se mueve solo) */}
      <button
        type="button"
        data-historic-follow
        aria-pressed={seguir}
        title={
          seguir && suspendido
            ? tr("geographic_view.historic.follow_paused", dict)
            : undefined
        }
        onClick={() => onSeguir(!seguir)}
        className={twMerge(
          "flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 transition-colors",
          seguir && !suspendido && "bg-blue-600 text-white hover:bg-blue-700",
          // en pausa: solo el borde azul, hasta el próximo play
          seguir &&
            suspendido &&
            "text-blue-600 ring-1 ring-blue-600 hover:bg-gray-100 dark:text-blue-400 dark:ring-blue-400 dark:hover:bg-gray-700",
          !seguir && "hover:bg-gray-100 dark:hover:bg-gray-700"
        )}
      >
        {seguir ? (
          <MdGpsFixed className="h-4 w-4" />
        ) : (
          <MdGpsNotFixed className="h-4 w-4" />
        )}
        {tr("geographic_view.historic.follow_truck", dict)}
      </button>
      {onDescargarCsv && (
        <>
          <span aria-hidden className="h-5 w-px bg-gray-200 dark:bg-gray-700" />
          <Tooltip
            content={tr("signal_historic.download_csv", dict)}
            placement="top"
            className="whitespace-nowrap text-xs"
          >
            <button
              type="button"
              data-historic-csv
              aria-label={tr("signal_historic.download_csv", dict)}
              onClick={onDescargarCsv}
              className="mr-1 flex h-7 w-7 items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              <HiDownload className="h-4 w-4" />
            </button>
          </Tooltip>
        </>
      )}
    </div>
  );
}
