"use client";

// Los síntomas del recorrido en el mapa: cada caso, donde estaba el camión
// cuando empezó. Al pasar el mouse, todo lo del caso (síntoma, condición, lo
// propio del síntoma, inicio, fin, duración, velocidad, viaje y conductor) en
// una tarjeta con el estilo de la del vehículo.
import { FormattedDate } from "@/features/common/components/formatted-date";
import ConditionIcon from "@/features/symptoms/components/condition-icon";
import { frameDelay, isLate } from "../../utils/frame-delays";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import {
  Conditions,
  getSymptom,
} from "@/features/symptoms/components/table-item.type";
import type { SintomaPunto } from "../layers/symptom_layer";
import { nombreSintoma } from "./historic-chart";
import { duracionHueco, posicionEn } from "./historic-playback";
import {
  IconoSintoma,
  iconoCondicion,
  nombreCondicion,
} from "./historic-sintomas";
import type { CasoDelRango } from "./use-casos-del-rango";

/** El ícono de "sin señal": esos casos muestran su duración en el mapa. */
const ICONO_SIN_SENAL = getSymptom("LOST SIGNAL").icon;

// Las tarjetas siguen el estilo de la del vehículo (PinTooltip dentro de
// MapTooltip): caja blanca con borde y sombra, el título en text-sm medium,
// "Dato: valor" en text-sm gris y los estados en una fila gris redondeada.
const CAJA =
  "pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-72 -translate-x-1/2 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800";
const SEPARADOR = "my-2 border-gray-200 dark:border-gray-700";
const ESTADO =
  "flex items-center gap-2 rounded-lg bg-gray-200 p-1 text-sm dark:bg-gray-700";

/** "Dato: valor", como en la tarjeta del vehículo. */
function Dato({
  etiqueta,
  children,
}: Readonly<{ etiqueta: string; children: React.ReactNode }>) {
  return (
    <div className="text-sm text-gray-600 dark:text-gray-300">
      {etiqueta}: {children}
    </div>
  );
}

/** La condición en su fila gris, con su ícono (como en el vehículo). */
function FilaCondicion({
  nivel,
  dict,
}: Readonly<{ nivel: number; dict: I18nRecord }>) {
  return (
    <div className={ESTADO}>
      <ConditionIcon
        condition={iconoCondicion(nivel)}
        dict={dict}
        size="h-6 w-6"
      />
      <span className="text-gray-600 dark:text-gray-300">
        {nombreCondicion(nivel, dict)}
      </span>
    </div>
  );
}

/** Los pulsos llegados tarde durante el caso: cuántos y el mayor retraso. */
export type RetrasoCaso = { cantidad: number; maxSeg: number };

export function retrasoEnCaso(
  pulsos: HistoricSignal[],
  desde: number,
  hasta: number
): RetrasoCaso | null {
  let cantidad = 0;
  let maxSeg = 0;
  for (const p of pulsos) {
    const t = Date.parse(p.timestamp);
    if (t < desde || t > hasta || !isLate(p)) continue;
    cantidad += 1;
    maxSeg = Math.max(maxSeg, frameDelay(p) ?? 0);
  }
  return cantidad > 0 ? { cantidad, maxSeg } : null;
}

/** Duración en minutos de un caso (abierto: hasta el fin del rango). */
function minutosDe(caso: CasoDelRango): number {
  return Math.max(Math.round((caso.hasta - caso.desde) / 60000), 0);
}

/**
 * Lo propio de cada síntoma, destacado en una fila gris: cuánto estuvo sin
 * señal, o los pulsos que llegaron tarde y cuánto.
 */
function DetalleSintoma({
  caso,
  sinSenal,
  retraso,
  dict,
}: Readonly<{
  caso: CasoDelRango;
  sinSenal: boolean;
  retraso: RetrasoCaso | null;
  dict: I18nRecord;
}>) {
  if (!sinSenal && !retraso) return null;
  return (
    <div className="mt-2 flex flex-col gap-1">
      {sinSenal && (
        <div data-detalle-sin-senal className={ESTADO}>
          <span className="font-normal text-gray-600 dark:text-gray-300">
            {tr("geographic_view.historic.no_signal_for", dict)}:
          </span>
          <span className="font-medium text-gray-700 dark:text-gray-200">
            {duracionHueco(minutosDe(caso))}
          </span>
        </div>
      )}
      {retraso && (
        <div data-detalle-retraso className={ESTADO}>
          <span className="font-normal text-gray-600 dark:text-gray-300">
            {tr("geographic_view.historic.late_pulses", dict)}:
          </span>
          <span className="font-medium text-gray-700 dark:text-gray-200">
            {retraso.cantidad} · {tr("geographic_view.historic.late_max", dict)}{" "}
            {duracionHueco(Math.round(retraso.maxSeg / 60))}
          </span>
        </div>
      )}
    </div>
  );
}

const MAX_EN_LISTA = 8;
export { SEPARADOR, minutosDe, iconoCondicion };

type PropsCaso = {
  caso: CasoDelRango;
  /** undefined: no se muestra la fila de velocidad */
  velocidad?: number | null;
  dict: I18nRecord;
  tipoIcono: string;
  /** los pulsos que llegaron tarde mientras duró el caso */
  retraso?: RetrasoCaso | null;
};

/** La tarjeta de un caso, sobre su marcador (al pasar el mouse). */
export function TarjetaCaso(props: Readonly<PropsCaso>) {
  const nombre = nombreSintoma(props.caso.nombre, props.dict);
  return (
    <div data-tarjeta-caso className={CAJA}>
      <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
        <IconoSintoma tipo={props.tipoIcono} nombre={nombre} />
        <span className="min-w-0 truncate">{nombre}</span>
      </div>
      <hr className={SEPARADOR} />
      <DatosCaso {...props} />
    </div>
  );
}

/** Lo que se sabe de un caso: condición, detalle, tiempos y datos. */
export function DatosCaso({
  caso,
  velocidad,
  dict,
  tipoIcono,
  retraso = null,
}: Readonly<PropsCaso>) {
  const sinSenal = getSymptom(tipoIcono).icon.src === ICONO_SIN_SENAL.src;
  return (
    <>
      <FilaCondicion nivel={caso.nivel} dict={dict} />
      <DetalleSintoma
        caso={caso}
        sinSenal={sinSenal}
        retraso={retraso}
        dict={dict}
      />
      <hr className={SEPARADOR} />
      <Dato etiqueta={tr("geographic_view.historic.case_start", dict)}>
        <FormattedDate
          date={new Date(caso.desde).toISOString()}
          format="datetime"
        />
      </Dato>
      <Dato etiqueta={tr("geographic_view.historic.case_end", dict)}>
        {caso.abierto ? (
          tr("geographic_view.historic.case_open", dict)
        ) : (
          <FormattedDate
            date={new Date(caso.hasta).toISOString()}
            format="datetime"
          />
        )}
      </Dato>
      <Dato etiqueta={tr("geographic_view.historic.case_duration", dict)}>
        {duracionHueco(minutosDe(caso))}
      </Dato>
      {velocidad !== undefined && (
        <Dato etiqueta={tr("geographic_view.speed", dict)}>
          {velocidad === null ? (
            "—"
          ) : (
            <span className="font-bold text-gray-900 dark:text-white">
              {velocidad} <span className="font-light">km/h</span>
            </span>
          )}
        </Dato>
      )}
      {caso.viaje && (
        <Dato etiqueta={tr("geographic_view.trip", dict)}>{caso.viaje}</Dato>
      )}
      {caso.conductor && (
        <Dato etiqueta={tr("geographic_view.historic.driver", dict)}>
          {caso.conductor}
        </Dato>
      )}
      <Dato etiqueta={tr("geographic_view.historic.case_treated", dict)}>
        {caso.tratado
          ? tr("geographic_view.historic.yes", dict)
          : tr("geographic_view.historic.no", dict)}
      </Dato>
    </>
  );
}

/** Un grupo de casos juntos: la lista, del peor al menos grave. */
export function TarjetaGrupo({
  casos,
  dict,
  iconoDe,
}: Readonly<{
  casos: CasoDelRango[];
  dict: I18nRecord;
  iconoDe: (nombre: string) => string;
}>) {
  return (
    <div data-tarjeta-grupo className={CAJA}>
      <div className="text-sm font-medium text-gray-900 dark:text-white">
        {casos.length} {tr("geographic_view.historic.cases", dict)}
      </div>
      <hr className={SEPARADOR} />
      <ListaCasos casos={casos} dict={dict} iconoDe={iconoDe} />
    </div>
  );
}

/**
 * Los casos en una lista, el peor primero: el ícono del síntoma, su nombre,
 * cuánto duró y el de su condición. Hasta MAX_EN_LISTA; el resto, contado.
 */
export function ListaCasos({
  casos,
  dict,
  iconoDe,
}: Readonly<{
  casos: CasoDelRango[];
  dict: I18nRecord;
  iconoDe: (nombre: string) => string;
}>) {
  const orden = [...casos].sort(
    (a, b) => b.nivel - a.nivel || a.desde - b.desde
  );
  const visibles = orden.slice(0, MAX_EN_LISTA);
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {visibles.map((c) => {
          const nombre = nombreSintoma(c.nombre, dict);
          return (
            <li
              key={c.id}
              className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
            >
              <IconoSintoma
                tipo={iconoDe(c.nombre)}
                nombre={nombre}
                className="h-5 w-5"
              />
              <span className="min-w-0 flex-1 truncate font-medium text-gray-900 dark:text-white">
                {nombre}
              </span>
              <span className="shrink-0">{duracionHueco(minutosDe(c))}</span>
              <ConditionIcon
                condition={iconoCondicion(c.nivel)}
                dict={dict}
                size="h-5 w-5"
              />
            </li>
          );
        })}
      </ul>
      {orden.length > visibles.length && (
        <div className="mt-1.5 text-sm text-gray-600 dark:text-gray-300">
          +{orden.length - visibles.length}
        </div>
      )}
    </>
  );
}

/** Los casos con su posición, como los puntos de SymptomLayer. */
export function puntosDeCasos(
  casos: CasoDelRango[],
  pulsos: HistoricSignal[],
  tiempos: number[],
  umbralMs: number,
  iconoDe: (nombre: string) => string
): (SintomaPunto<CasoDelRango> & { velocidad: number | null })[] {
  return casos.flatMap((caso) => {
    // dónde estaba el camión cuando empezó el caso
    const punto = posicionEn(pulsos, tiempos, caso.desde, umbralMs);
    if (!punto) return [];
    const img = getSymptom(iconoDe(caso.nombre)).icon;
    // un sin señal lleva en el mapa cuánto duró (antes era un aviso aparte)
    const etiqueta =
      img.src === ICONO_SIN_SENAL.src
        ? duracionHueco(
            Math.max(Math.round((caso.hasta - caso.desde) / 60000), 0)
          )
        : null;
    const cond = Conditions[iconoCondicion(caso.nivel)]?.icon;
    return [
      {
        id: caso.id,
        longitude: punto.longitude,
        latitude: punto.latitude,
        nivel: caso.nivel,
        icono: { url: img.src, width: img.width, height: img.height },
        condicion: cond
          ? { url: cond.src, width: cond.width, height: cond.height }
          : null,
        cantidad: 1,
        etiqueta,
        origen: caso,
        velocidad: punto.sinSenal != null ? null : punto.speed,
      },
    ];
  });
}
