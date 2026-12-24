"use client";

import { useEffect, useRef } from "react";
import { useSWRConfig } from "swr";
import MapVisualization from "./map-visualization";
import {
  useMapPositions,
  useMapPositionsResume,
} from "@/features/common/providers/client-api.provider";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { MapPositionResume } from "../types/map";
import {
  historicoListo,
  useGeographicProfile,
} from "../profiles/geographic-profile-context";

/** Las claves SWR de la flota en vivo (useMapPositions y su resumen). */
const CLAVES_FLOTA = ["/app/api/map", "/app/api/map/resume"];

export default function ClientMapStarter({ dict }: { dict: I18nRecord }) {
  const { activeView, historico } = useGeographicProfile();
  // siguiendo un vehículo en Histórico: la flota no se pide ni se guarda
  const siguiendo = activeView === "historic" && historicoListo(historico);
  // Lugares sí pide la flota (sigue en el mapa); solo el seguimiento de
  // Histórico la suelta
  const trucksEnabled = !siguiendo;
  const { cache } = useSWRConfig();
  useEffect(() => {
    if (!siguiendo) return;
    // sin clave SWR deja de pedir, pero conserva la última respuesta en su
    // caché: se borra para que esos miles de camiones no queden en memoria
    for (const clave of CLAVES_FLOTA) cache.delete(clave);
  }, [siguiendo, cache]);
  const { positions: mapPositions, isLoading, error } = useMapPositions({
    enabled: trucksEnabled,
  });

  const { data: mapPositionsResume } = useMapPositionsResume({
    enabled: trucksEnabled,
  });

  const mapShown = useRef(false);
  // Places opens without waiting for the trucks; they join when they load.
  const waitingForTrucks =
    activeView !== "places" && isLoading && !mapShown.current;

  if (!waitingForTrucks) {
    mapShown.current = true;
  }

  if (waitingForTrucks) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 animate-pulse">
        <div className="absolute top-5 left-5 flex flex-col gap-1 items-center justify-center">
          <div className="bg-gray-200 dark:bg-gray-700 h-10 w-10 flex flex-col gap-2 rounded-full animate-pulse" />
          <div className="bg-gray-200 dark:bg-gray-700 h-10 w-10 flex flex-col gap-2 rounded-full animate-pulse" />
          <div className="bg-gray-200 dark:bg-gray-700 h-10 w-10 flex flex-col gap-2 rounded-full animate-pulse" />
          <div className="bg-gray-200 dark:bg-gray-700 h-10 w-10 flex flex-col gap-2 rounded-full animate-pulse" />
        </div>
        <div className="absolute top-5 right-5 flex flex-col gap-1 items-center justify-center">
          <div className="bg-gray-200 dark:bg-gray-700 h-10 w-10 flex flex-col gap-2 rounded-full animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    console.error("Map error:", error);
    // Continue rendering with empty data instead of showing error
  }

  return (
    <MapVisualization
      dict={dict}
      mapPositions={mapPositions}
      mapPositionsResume={mapPositionsResume as MapPositionResume}
      isLoading={isLoading}
    />
  );
}
