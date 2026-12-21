"use client";

// El recorrido de Histórico dibujado como un trayecto de Lugares: la misma
// línea azul y las mismas flechas de sentido, del primer pulso al último.
// Donde no hubo señal no se inventa el camino: una línea punteada y tenue,
// sin flechas, con un ícono de "sin señal" y cuánto duró en su mitad.
import { useEffect, useMemo } from "react";
import { Layer, Marker, Source, useMap } from "react-map-gl";
import { HiOutlineStatusOffline } from "react-icons/hi";
import {
  FlechasRuta,
  useFlechaRuta,
} from "@/features/places/routes/route-arrows";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { duracionHueco, type Hueco } from "./historic-playback";

/** Las capas del recorrido, de abajo hacia arriba. */
export const CAPAS_RECORRIDO = [
  "historic-gaps-casing",
  "historic-gaps-line",
  "historic-route-line",
  "historic-route-flechas",
];

/**
 * El recorrido encima de las demás capas del mapa (las geocercas de Lugares
 * se agregan cuando cargan, y quedarían arriba): se vuelve a subir cada vez
 * que el estilo cambia o llegan capas nuevas.
 */
function useRecorridoArriba() {
  const { current: mapa } = useMap();
  useEffect(() => {
    const map = mapa?.getMap();
    if (!map) return;
    const subir = () => {
      // a medio cargar un estilo, getStyle y moveLayer lanzan: se espera al
      // próximo evento
      if (!map.isStyleLoaded()) return;
      try {
        const capas = map.getStyle()?.layers ?? [];
        const ultimas = capas.slice(-CAPAS_RECORRIDO.length).map((l) => l.id);
        // ya está arriba y en orden: nada que mover (evita un bucle)
        if (ultimas.join() === CAPAS_RECORRIDO.join()) return;
        for (const id of CAPAS_RECORRIDO)
          if (map.getLayer(id)) map.moveLayer(id);
      } catch {
        // el mapa se está desmontando o cambiando de estilo: la próxima vez
      }
    };
    subir();
    map.on("styledata", subir);
    map.on("idle", subir);
    return () => {
      map.off("styledata", subir);
      map.off("idle", subir);
    };
  }, [mapa]);
}

/** Como los trayectos: sin simplificar la línea (tolerancia 0). */
const GEOJSON_EXACTO = 0;

export default function HistoricRouteLayers({
  dict,
  tramos,
  huecos,
}: Readonly<{
  dict: I18nRecord;
  /** los tramos con señal continua */
  tramos: [number, number][][];
  /** los tramos sin señal entre ellos */
  huecos: Hueco[];
}>) {
  // la imagen de la flecha se registra en el mapa (también en Lugares)
  useFlechaRuta();
  useRecorridoArriba();
  const lineas = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: tramos.map((coordinates) => ({
        type: "Feature" as const,
        properties: {},
        geometry: { type: "LineString" as const, coordinates },
      })),
    }),
    [tramos]
  );
  const silencios = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: huecos.map((h) => ({
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates: [h.desde, h.hasta],
        },
      })),
    }),
    [huecos]
  );
  const sinSenal = tr("geographic_view.historic.no_signal", dict);
  return (
    <>
      <Source
        id="historic-gaps"
        type="geojson"
        tolerance={GEOJSON_EXACTO}
        data={silencios}
      >
        {/* un borde oscuro bajo el punteado blanco: se ve sobre tierra
            clara y sobre oscura */}
        <Layer
          id="historic-gaps-casing"
          type="line"
          paint={{
            "line-color": "#111827",
            "line-width": 5,
            "line-opacity": 0.55,
          }}
        />
        <Layer
          id="historic-gaps-line"
          type="line"
          paint={{
            "line-color": "#FFFFFF",
            "line-width": 2.5,
            "line-opacity": 1,
            "line-dasharray": [2, 1.5],
          }}
        />
      </Source>
      <Source
        id="historic-route"
        type="geojson"
        tolerance={GEOJSON_EXACTO}
        data={lineas}
      >
        {/* el mismo trazo que "tray-line" en Lugares */}
        <Layer
          id="historic-route-line"
          type="line"
          paint={{
            "line-color": "#1C64F2",
            "line-width": 2.5,
            "line-opacity": 0.8,
          }}
        />
        <FlechasRuta id="historic-route-flechas" />
      </Source>
      {huecos.map((h) => (
        <Marker
          key={`${h.desde.join()}-${h.hasta.join()}`}
          longitude={h.mitad[0]}
          latitude={h.mitad[1]}
          anchor="center"
        >
          <span
            data-historic-gap
            title={`${sinSenal} · ${duracionHueco(h.minutos)}`}
            className="flex items-center gap-1 rounded-full border border-gray-300 bg-white/95 px-1.5 py-0.5 text-[11px] font-medium text-gray-700 shadow dark:border-gray-600 dark:bg-gray-800/95 dark:text-gray-200"
          >
            <HiOutlineStatusOffline className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" />
            {duracionHueco(h.minutos)}
          </span>
        </Marker>
      ))}
    </>
  );
}
