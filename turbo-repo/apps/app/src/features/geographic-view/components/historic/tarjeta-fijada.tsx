"use client";

// La tarjeta de un síntoma (o de un grupo) fijada con un clic: la misma
// tarjeta flotante que la del vehículo en la vista general (MapTooltip, que se
// arrastra), abierta donde se hizo clic. En un grupo,
// pasar el mouse por una fila muestra en el mapa solo ese caso; un clic lo
// deja enfocado y abre su detalle. Se cierra con ✕, Esc o un clic en el mapa.
import { useEffect } from "react";
import MapTooltip from "../map-tooltip";
import ConditionIcon from "@/features/symptoms/components/condition-icon";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { nombreSintoma } from "./historic-chart";
import { duracionHueco } from "./historic-playback";
import { IconoSintoma } from "./historic-sintomas";
import {
  DatosCaso,
  iconoCondicion,
  minutosDe,
  SEPARADOR,
  type RetrasoCaso,
} from "./historic-symptom-markers";
import type { CasoDelRango } from "./use-casos-del-rango";

export default function TarjetaFijada({
  x,
  y,
  casos,
  dict,
  iconoDe,
  velocidadDe,
  retrasoDe,
  bloqueado,
  onPrevia,
  onBloquear,
  onCerrar,
}: Readonly<{
  /** dónde se hizo clic, en el mapa (px) */
  x: number;
  y: number;
  casos: CasoDelRango[];
  dict: I18nRecord;
  iconoDe: (nombre: string) => string;
  velocidadDe: (caso: CasoDelRango) => number | null;
  retrasoDe: (caso: CasoDelRango) => RetrasoCaso | null;
  /** el caso enfocado con un clic (su detalle abierto) */
  bloqueado: string | null;
  /** el caso de la fila bajo el mouse (null al salir de la lista) */
  onPrevia: (caso: CasoDelRango | null) => void;
  onBloquear: (caso: CasoDelRango | null) => void;
  onCerrar: () => void;
}>) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    globalThis.addEventListener("keydown", alTeclear);
    return () => globalThis.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  const orden = [...casos].sort(
    (a, b) => b.nivel - a.nivel || a.desde - b.desde
  );
  const unico = orden.length === 1 ? orden[0] : null;
  return (
    <MapTooltip
      left={x + 12}
      top={y + 12}
      // MapTooltip avisa el cierre con null (y el arrastre con una función)
      setHoverInfo={(v: unknown) => {
        if (v === null || v === undefined) onCerrar();
      }}
    >
      <div
        data-tarjeta-fijada
        className="w-80 px-3 pb-3"
        // los clics en la tarjeta no llegan al mapa (no la cierran)
        onClick={(e) => e.stopPropagation()}
      >
        {unico ? (
          <>
            <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
              <IconoSintoma
                tipo={iconoDe(unico.nombre)}
                nombre={nombreSintoma(unico.nombre, dict)}
              />
              <span className="min-w-0 truncate">
                {nombreSintoma(unico.nombre, dict)}
              </span>
            </div>
            <hr className={SEPARADOR} />
            <DatosCaso
              caso={unico}
              velocidad={velocidadDe(unico)}
              dict={dict}
              tipoIcono={iconoDe(unico.nombre)}
              retraso={retrasoDe(unico)}
            />
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
              {orden.length} {tr("geographic_view.historic.cases", dict)}
            </div>
            <hr className={SEPARADOR} />
            {/* todos, del peor al menos grave; con scroll si son muchos */}
            <ul
              className="-mx-1 flex max-h-80 flex-col gap-0.5 overflow-y-auto"
              onMouseLeave={() => onPrevia(null)}
            >
              {orden.map((c) => {
                const nombre = nombreSintoma(c.nombre, dict);
                const abierto = bloqueado === c.id;
                return (
                  <li key={c.id} data-caso-fila={c.id}>
                    <button
                      type="button"
                      aria-expanded={abierto}
                      onMouseEnter={() => onPrevia(c)}
                      onClick={() => onBloquear(abierto ? null : c)}
                      className={`flex w-full items-center gap-2 rounded px-1 py-1 text-left text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 ${
                        abierto ? "bg-gray-100 dark:bg-gray-700" : ""
                      }`}
                    >
                      <IconoSintoma
                        tipo={iconoDe(c.nombre)}
                        nombre={nombre}
                        className="h-5 w-5"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-gray-900 dark:text-white">
                        {nombre}
                      </span>
                      <span className="shrink-0">
                        {duracionHueco(minutosDe(c))}
                      </span>
                      <ConditionIcon
                        condition={iconoCondicion(c.nivel)}
                        dict={dict}
                        size="h-5 w-5"
                      />
                    </button>
                    {abierto && (
                      <div className="mx-1 mb-1 rounded border border-gray-200 p-2 dark:border-gray-700">
                        <DatosCaso
                          caso={c}
                          velocidad={velocidadDe(c)}
                          dict={dict}
                          tipoIcono={iconoDe(c.nombre)}
                          retraso={retrasoDe(c)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </MapTooltip>
  );
}
