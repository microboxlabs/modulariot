// Los casos (síntomas) del vehículo en el rango de Histórico, para marcarlos
// en el gráfico. La misma lista que la torre de control, filtrada por patente
// y fechas, con o sin operador.
import { useMemo } from "react";
import useSWR from "swr";
import type { SymptomTableResponse } from "@/features/symptoms/types/symptoms";

export type CasoDelRango = {
  id: string;
  nombre: string;
  nivel: number;
  desde: number;
  hasta: number;
  /** sigue abierto (su fin es el del rango, no uno propio) */
  abierto: boolean;
  /** el viaje (su código si lo tiene) y el conductor; vacíos si no hay */
  viaje: string;
  conductor: string;
  /** la condición en texto, como la entrega la lista */
  condicion: string;
  tratado: boolean;
};

/** Hasta cuántos casos se piden (una página). */
const MAX_CASOS = 200;

export function casosUrl(placa: string, desde: string, hasta: string) {
  if (!placa || !desde || !hasta) return null;
  const params = new URLSearchParams({
    asset_id: placa,
    from: desde,
    to: hasta,
    page: "1",
    limit: String(MAX_CASOS),
    operator: "all",
  });
  return `/app/api/symptoms/table?${params}`;
}

/** Las filas como tramos: un caso abierto llega hasta el final del rango. */
export function casosComoTramos(
  respuesta: SymptomTableResponse | undefined,
  hastaRango: number
): CasoDelRango[] {
  return (respuesta?.data ?? []).flatMap((fila) => {
    const desde = Date.parse(fila.date ?? "");
    if (!Number.isFinite(desde)) return [];
    const fin = Date.parse(fila.endDate ?? "");
    return [
      {
        id: String(fila.id),
        nombre: fila.alertType || fila.condition || "",
        nivel: Number(fila.icu_code) || 0,
        desde,
        hasta: Number.isFinite(fin) ? fin : hastaRango,
        abierto: !Number.isFinite(fin),
        viaje: String(fila.tripCode || fila.trip || ""),
        conductor: String(fila.driver || ""),
        condicion: String(fila.condition || ""),
        tratado: Boolean(fila.status),
      },
    ];
  });
}

export function useCasosDelRango(placa: string, desde: string, hasta: string) {
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<SymptomTableResponse>(
      casosUrl(placa, desde, hasta),
      async (url: string) => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      },
      { revalidateOnFocus: false }
    );
  // la misma lista mientras no cambien los datos: si no, cada render del
  // mapa (zoom, hover) rehacía los síntomas, su agrupado y su capa
  const casos = useMemo(
    () => casosComoTramos(data, Date.parse(hasta)),
    [data, hasta]
  );
  return {
    casos,
    cargando: isLoading,
    error: !!error,
    /** pidiéndolos otra vez, solo o con `reintentar` */
    reintentando: !!error && isValidating,
    reintentar: () => void mutate(),
  };
}
