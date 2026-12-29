"use client";

// La sección de información de la barra de Histórico: qué pasaba en el
// instante bajo el cursor del gráfico (o, sin cursor, en el de la
// reproducción): la hora, la velocidad, si había señal y qué síntoma.
import { HiOutlineStatusOffline } from "react-icons/hi";
import { FormattedDate } from "@/features/common/components/formatted-date";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { nombreSintoma, type SegmentoNivel } from "./historic-chart";
import {
  IconoSintoma,
  nombreCondicion,
  useIconosSintomas,
} from "./historic-sintomas";
import { duracionHueco, pulsoAnterior, type Hueco } from "./historic-playback";
import { frameDelay, isLate } from "../../utils/frame-delays";

/** Lo que había en un instante. */
export type InfoInstante = {
  t: number;
  /** la velocidad del último pulso; null sin pulso o sin señal */
  velocidad: number | null;
  /** el silencio en que cae, si cae en uno */
  hueco: Hueco | null;
  /** el síntoma de mayor nivel abierto en ese momento */
  sintoma: SegmentoNivel | null;
  /** si el último pulso llegó tarde, cuántos segundos; si no, null */
  retrasoSeg: number | null;
  /** metros desde el pulso anterior (null sin pulso) */
  tramoM: number | null;
  /** metros recorridos desde el inicio del rango hasta ese pulso */
  recorridoM: number | null;
};

/** Los metros recorridos hasta cada pulso, inclusive (suma de `distance`). */
export function distanciaAcumulada(pulsos: HistoricSignal[]): number[] {
  let total = 0;
  return pulsos.map((p) => (total += Number(p.distance) || 0));
}

/** Metros como km con un decimal. */
export function km(metros: number): string {
  return `${(metros / 1000).toFixed(1)} km`;
}

export function infoEn(
  t: number,
  pulsos: HistoricSignal[],
  tiempos: number[],
  huecos: Hueco[],
  segmentos: SegmentoNivel[],
  acumulado?: number[]
): InfoInstante {
  const hueco = huecos.find((h) => h.desdeMs < t && t < h.hastaMs) ?? null;
  const i = pulsoAnterior(tiempos, t);
  const velocidad =
    hueco || i < 0 || t > (tiempos.at(-1) ?? 0)
      ? null
      : Number(pulsos[i]?.speed) || 0;
  const sintoma = segmentos.find((s) => s.desde <= t && t < s.hasta) ?? null;
  const pulso = velocidad === null ? undefined : pulsos[i];
  const retrasoSeg = pulso && isLate(pulso) ? frameDelay(pulso) : null;
  const tramoM = pulso ? Number(pulso.distance) || 0 : null;
  const recorridoM = i < 0 ? null : (acumulado ?? distanciaAcumulada(pulsos))[i];
  return { t, velocidad, hueco, sintoma, retrasoSeg, tramoM, recorridoM };
}

const ETIQUETA = "text-[10px] uppercase tracking-wide text-gray-400";

/**
 * Una columna: su rótulo no cambia, solo el valor. Tiene un ancho mínimo
 * (la tarjeta no salta al cambiar el valor) y crece con el espacio que sobra.
 */
function Campo({
  etiqueta,
  ancho,
  children,
}: Readonly<{ etiqueta: string; ancho: string; children: React.ReactNode }>) {
  return (
    <div className={`flex min-w-0 flex-col ${ancho}`}>
      <span className={ETIQUETA}>{etiqueta}</span>
      <span className="flex h-5 min-w-0 items-center gap-1.5 truncate">
        {children}
      </span>
    </div>
  );
}

export default function HistoricInfo({
  dict,
  info,
  bajoCursor,
}: Readonly<{
  dict: I18nRecord;
  info: InfoInstante;
  /** true: es lo que está bajo el cursor; false: el instante reproducido */
  bajoCursor: boolean;
}>) {
  const iconoDe = useIconosSintomas();
  const { t, velocidad, hueco, sintoma, retrasoSeg, tramoM, recorridoM } =
    info;
  let estado: React.ReactNode;
  if (hueco)
    estado = (
      <>
        <HiOutlineStatusOffline className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">
          {tr("geographic_view.historic.no_signal", dict)} ·{" "}
          {duracionHueco(hueco.minutos)}
        </span>
      </>
    );
  else if (velocidad === null) estado = "—";
  else
    estado = (
      <span className="truncate">
        {velocidad > 0
          ? tr("geographic_view.historic.moving", dict)
          : tr("geographic_view.historic.stopped", dict)}
        {/* el pulso llegó tarde: en el mapa, ese tramo va en gris */}
        {retrasoSeg !== null && (
          <span className="text-gray-500 dark:text-gray-400">
            {" · "}
            {tr("geographic_view.historic.late_by", dict)}{" "}
            {duracionHueco(Math.round(retrasoSeg / 60))}
          </span>
        )}
      </span>
    );

  const primero = sintoma?.nombres[0];
  return (
    // columnas de ancho fijo: lo que cambia es el valor, no la tarjeta
    <div
      data-historic-info
      data-bajo-cursor={bajoCursor}
      className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden rounded-lg border border-gray-200 px-3 py-1 dark:border-gray-700"
    >
      <Campo
        ancho="min-w-36 flex-1"
        etiqueta={
          bajoCursor
            ? tr("geographic_view.historic.at_cursor", dict)
            : tr("geographic_view.historic.at_playhead", dict)
        }
      >
        <span className="font-semibold tabular-nums text-gray-900 dark:text-white">
          <FormattedDate date={new Date(t).toISOString()} format="datetime" />
        </span>
      </Campo>
      <Campo
        ancho="min-w-20 flex-1"
        etiqueta={tr("geographic_view.speed", dict)}
      >
        <span className="tabular-nums">
          {velocidad === null ? "—" : `${velocidad} km/h`}
        </span>
      </Campo>
      <Campo
        ancho="min-w-32 flex-1"
        etiqueta={tr("geographic_view.historic.distance", dict)}
      >
        {/* lo recorrido hasta ese pulso, y lo que avanzó desde el anterior */}
        <span className="truncate tabular-nums">
          {recorridoM === null ? "—" : km(recorridoM)}
          {tramoM !== null && tramoM > 0 && (
            <span className="text-gray-500 dark:text-gray-400">
              {" · +"}
              {km(tramoM)}
            </span>
          )}
        </span>
      </Campo>
      <Campo
        ancho="min-w-40 flex-[1.5]"
        etiqueta={tr("geographic_view.historic.state", dict)}
      >
        {estado}
      </Campo>
      <Campo
        ancho="min-w-36 flex-1"
        etiqueta={tr("geographic_view.historic.condition", dict)}
      >
        {/* la condición en texto, sin ícono */}
        <span className="truncate">
          {sintoma ? nombreCondicion(sintoma.nivel, dict) : "—"}
        </span>
      </Campo>
      <Campo
        ancho="min-w-56 flex-[2]"
        etiqueta={tr("geographic_view.historic.symptoms", dict)}
      >
        {primero ? (
          <>
            {/* el ícono que el síntoma tiene en Ajustes › Síntomas */}
            <IconoSintoma
              tipo={iconoDe(primero)}
              nombre={nombreSintoma(primero, dict)}
              className="h-5 w-5"
            />
            <span className="truncate">
              {sintoma.nombres.map((n) => nombreSintoma(n, dict)).join(" · ")}
            </span>
          </>
        ) : (
          "—"
        )}
      </Campo>
    </div>
  );
}
