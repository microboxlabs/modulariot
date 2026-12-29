"use client";

// La tarjeta de un síntoma (o de un grupo) fijada con un clic: la misma
// tarjeta flotante que la del vehículo en la vista general (MapTooltip, que se
// arrastra), abierta donde se hizo clic. En un grupo,
// pasar el mouse por una fila muestra en el mapa solo ese caso; un clic lo
// deja enfocado y abre su detalle. Se cierra con ✕, Esc o un clic en el mapa.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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
            <ListaCasosFijables
              casos={orden}
              dict={dict}
              iconoDe={iconoDe}
              velocidadDe={velocidadDe}
              retrasoDe={retrasoDe}
              bloqueado={bloqueado}
              onPrevia={onPrevia}
              onBloquear={onBloquear}
            />
          </>
        )}
      </div>
    </MapTooltip>
  );
}

/**
 * Los casos de un grupo, como en su tarjeta fijada: pasar el mouse por una fila
 * la muestra en el mapa (onPrevia) y un clic la deja enfocada con su detalle
 * abierto (onBloquear; otro clic la suelta). Con scroll si son muchos.
 */
export function ListaCasosFijables({
  casos,
  dict,
  iconoDe,
  velocidadDe,
  retrasoDe,
  bloqueado,
  onPrevia,
  onBloquear,
  detalleAlLado = false,
}: Readonly<{
  /** ya ordenados */
  casos: CasoDelRango[];
  dict: I18nRecord;
  iconoDe: (nombre: string) => string;
  velocidadDe: (caso: CasoDelRango) => number | null;
  retrasoDe: (caso: CasoDelRango) => RetrasoCaso | null;
  bloqueado: string | null;
  onPrevia: (caso: CasoDelRango | null) => void;
  onBloquear: (caso: CasoDelRango | null) => void;
  /**
   * El detalle en su propia tarjeta flotante, al costado de la lista (al
   * pasar el mouse, y fija con un clic), no abierto dentro de la fila.
   */
  detalleAlLado?: boolean;
}>) {
  // dónde está cada fila: la tarjeta de al lado se alinea con ella
  const [previa, setPrevia] = useState<{ id: string; fila: DOMRect } | null>(
    null
  );
  const [fija, setFija] = useState<DOMRect | null>(null);
  const casoPrevia = casos.find((c) => c.id === previa?.id) ?? null;
  const casoFijo = casos.find((c) => c.id === bloqueado) ?? null;
  // con el mouse sobre otra fila, esa; si no, la fijada
  const alLado = detalleAlLado
    ? cualAlLado(casoPrevia, previa?.fila ?? null, casoFijo, fija)
    : null;
  return (
    <>
      <ul
        className="-mx-1 flex max-h-80 flex-col gap-0.5 overflow-y-auto"
        onMouseLeave={() => {
          setPrevia(null);
          onPrevia(null);
        }}
      >
        {casos.map((c) => {
          const nombre = nombreSintoma(c.nombre, dict);
          const abierto = bloqueado === c.id;
          return (
            <li key={c.id} data-caso-fila={c.id}>
              <button
                type="button"
                aria-expanded={abierto}
                onMouseEnter={(e) => {
                  setPrevia({
                    id: c.id,
                    fila: e.currentTarget.getBoundingClientRect(),
                  });
                  onPrevia(c);
                }}
                onClick={(e) => {
                  setFija(
                    abierto ? null : e.currentTarget.getBoundingClientRect()
                  );
                  onBloquear(abierto ? null : c);
                }}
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
                <span className="shrink-0">{duracionHueco(minutosDe(c))}</span>
                <ConditionIcon
                  condition={iconoCondicion(c.nivel)}
                  dict={dict}
                  size="h-5 w-5"
                />
              </button>
              {abierto && !detalleAlLado && (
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
      {alLado &&
        createPortal(
          <TarjetaAlLado
            caso={alLado.caso}
            fila={alLado.fila}
            fija={alLado.fija}
            dict={dict}
            tipoIcono={iconoDe(alLado.caso.nombre)}
            velocidad={velocidadDe(alLado.caso)}
            retraso={retrasoDe(alLado.caso)}
            onCerrar={() => {
              setFija(null);
              onBloquear(null);
            }}
          />,
          document.body
        )}
    </>
  );
}

/** Qué caso va en la tarjeta de al lado: el de la fila bajo el mouse, o el fijado. */
function cualAlLado(
  casoPrevia: CasoDelRango | null,
  filaPrevia: DOMRect | null,
  casoFijo: CasoDelRango | null,
  filaFija: DOMRect | null
): { caso: CasoDelRango; fila: DOMRect; fija: boolean } | null {
  if (casoPrevia && filaPrevia) {
    return {
      caso: casoPrevia,
      fila: filaPrevia,
      fija: casoPrevia === casoFijo,
    };
  }
  if (casoFijo && filaFija)
    return { caso: casoFijo, fila: filaFija, fija: true };
  return null;
}

const ANCHO_AL_LADO = 288; // w-72

/** A la derecha de la fila si cabe; si no, a la izquierda. */
export function posicionAlLado(
  fila: DOMRect,
  anchoVentana: number,
  altoVentana: number
): { left: number; top: number } {
  const margen = 12;
  const left =
    fila.right + margen + ANCHO_AL_LADO <= anchoVentana
      ? fila.right + margen
      : Math.max(margen, fila.left - margen - ANCHO_AL_LADO);
  const top = Math.max(margen, Math.min(fila.top - 12, altoVentana - 340));
  return { left, top };
}

/** El detalle de un caso, flotando al costado de su fila (como su tarjeta). */
function TarjetaAlLado({
  caso,
  fila,
  fija,
  dict,
  tipoIcono,
  velocidad,
  retraso,
  onCerrar,
}: Readonly<{
  caso: CasoDelRango;
  fila: DOMRect;
  fija: boolean;
  dict: I18nRecord;
  tipoIcono: string;
  velocidad: number | null;
  retraso: RetrasoCaso | null;
  onCerrar: () => void;
}>) {
  useEffect(() => {
    if (!fija) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    globalThis.addEventListener("keydown", alTeclear);
    return () => globalThis.removeEventListener("keydown", alTeclear);
  }, [fija, onCerrar]);
  const nombre = nombreSintoma(caso.nombre, dict);
  return (
    <div
      data-tarjeta-al-lado
      className={`fixed z-[1000] w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800 ${
        fija ? "" : "pointer-events-none"
      }`}
      style={posicionAlLado(
        fila,
        globalThis.innerWidth,
        globalThis.innerHeight
      )}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
        <IconoSintoma tipo={tipoIcono} nombre={nombre} />
        <span className="min-w-0 flex-1 truncate">{nombre}</span>
        {fija && (
          <button
            type="button"
            aria-label={tr("common.close", dict)}
            onClick={onCerrar}
            className="shrink-0 rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            ✕
          </button>
        )}
      </div>
      <hr className={SEPARADOR} />
      <DatosCaso
        caso={caso}
        velocidad={velocidad}
        dict={dict}
        tipoIcono={tipoIcono}
        retraso={retraso}
      />
    </div>
  );
}
