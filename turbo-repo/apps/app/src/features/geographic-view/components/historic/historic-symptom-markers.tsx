"use client";

// Los síntomas del recorrido en el mapa: cada caso, donde estaba el camión
// cuando empezó, con el ícono de su condición. Al pasar el mouse, todo lo
// del caso: síntoma (con su ícono), condición, inicio, fin, duración,
// velocidad, viaje y conductor.
import { FormattedDate } from "@/features/common/components/formatted-date";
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

function Fila({
  etiqueta,
  children,
}: Readonly<{ etiqueta: string; children: React.ReactNode }>) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-gray-500 dark:text-gray-400">{etiqueta}</span>
      <span className="text-right font-medium text-gray-900 dark:text-white">
        {children}
      </span>
    </div>
  );
}

const MAX_EN_LISTA = 8;

export function TarjetaCaso({
  caso,
  velocidad,
  dict,
  tipoIcono,
}: Readonly<{
  caso: CasoDelRango;
  velocidad: number | null;
  dict: I18nRecord;
  tipoIcono: string;
}>) {
  const minutos = Math.round((caso.hasta - caso.desde) / 60000);
  const nombre = nombreSintoma(caso.nombre, dict);
  return (
    <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-xl dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-2 flex items-center gap-2">
        <IconoSintoma
          tipo={tipoIcono}
          nombre={nombre}
          dict={dict}
          size="h-6 w-6"
        />
        <span className="font-semibold text-gray-900 dark:text-white">
          {nombre}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <Fila etiqueta={tr("geographic_view.historic.condition", dict)}>
          {nombreCondicion(caso.nivel, dict)}
        </Fila>
        <Fila etiqueta={tr("geographic_view.historic.case_start", dict)}>
          <FormattedDate
            date={new Date(caso.desde).toISOString()}
            format="datetime"
          />
        </Fila>
        <Fila etiqueta={tr("geographic_view.historic.case_end", dict)}>
          {caso.abierto ? (
            tr("geographic_view.historic.case_open", dict)
          ) : (
            <FormattedDate
              date={new Date(caso.hasta).toISOString()}
              format="datetime"
            />
          )}
        </Fila>
        <Fila etiqueta={tr("geographic_view.historic.case_duration", dict)}>
          {duracionHueco(Math.max(minutos, 0))}
        </Fila>
        <Fila etiqueta={tr("geographic_view.speed", dict)}>
          {velocidad === null ? "—" : `${velocidad} km/h`}
        </Fila>
        {caso.viaje && (
          <Fila etiqueta={tr("geographic_view.trip", dict)}>{caso.viaje}</Fila>
        )}
        {caso.conductor && (
          <Fila etiqueta={tr("geographic_view.historic.driver", dict)}>
            {caso.conductor}
          </Fila>
        )}
        <Fila etiqueta={tr("geographic_view.historic.case_treated", dict)}>
          {caso.tratado
            ? tr("geographic_view.historic.yes", dict)
            : tr("geographic_view.historic.no", dict)}
        </Fila>
      </div>
    </div>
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
  const orden = [...casos].sort(
    (a, b) => b.nivel - a.nivel || a.desde - b.desde
  );
  const visibles = orden.slice(0, MAX_EN_LISTA);
  return (
    <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-xl dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-2 font-semibold text-gray-900 dark:text-white">
        {casos.length} {tr("geographic_view.historic.cases", dict)}
      </div>
      <ul className="flex flex-col gap-1.5">
        {visibles.map((c) => {
          const nombre = nombreSintoma(c.nombre, dict);
          return (
            <li key={c.id} className="flex items-center gap-2">
              <IconoSintoma
                tipo={iconoDe(c.nombre)}
                nombre={nombre}
                dict={dict}
                size="h-5 w-5"
              />
              <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-white">
                {nombre}
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                {nombreCondicion(c.nivel, dict)}
              </span>
            </li>
          );
        })}
      </ul>
      {orden.length > visibles.length && (
        <div className="mt-1.5 text-gray-500 dark:text-gray-400">
          +{orden.length - visibles.length}
        </div>
      )}
    </div>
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
        origen: caso,
        velocidad: punto.sinSenal != null ? null : punto.speed,
      },
    ];
  });
}
