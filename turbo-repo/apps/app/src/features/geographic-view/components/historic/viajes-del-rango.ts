// Los viajes del recorrido: cada tramo seguido de pulsos con el mismo viaje,
// y entre ellos los tramos sin viaje (en gris), cada uno lo suyo.
// Sirven para marcar en el gráfico dónde empieza cada uno y, con el cursor
// dentro de uno, atenuar los demás en el mapa.
import { tripIdOfSignal } from "@/features/signal-history/utils/signal-legs";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";

export type Viaje = {
  /** el código del viaje; "" en un tramo sin viaje (entre viajes) */
  id: string;
  /** un tramo sin viaje: va en gris y se enfoca igual que un viaje */
  sinViaje: boolean;
  desde: number;
  hasta: number;
  /** el primer y el último pulso del viaje (índices en `pulsos`) */
  i: number;
  j: number;
};

export function viajesDelRango(
  pulsos: Pick<HistoricSignal, "tripid">[],
  tiempos: number[]
): Viaje[] {
  const viajes: Viaje[] = [];
  let actual: Viaje | null = null;
  pulsos.forEach((p, k) => {
    const id = tripIdOfSignal(p.tripid) ?? "";
    if (actual && actual.id === id) {
      actual.j = k;
      actual.hasta = tiempos[k];
      return;
    }
    // el tramo anterior llega hasta aquí: sin huecos entre uno y otro
    if (actual) actual.hasta = tiempos[k];
    actual = { id, sinViaje: !id, desde: tiempos[k], hasta: tiempos[k], i: k, j: k };
    viajes.push(actual);
  });
  // sin ningún viaje no hay nada que distinguir
  return viajes.some((v) => !v.sinViaje) ? viajes : [];
}

/** El viaje en curso en el instante `t`, si lo hay. */
export function viajeEn(viajes: Viaje[], t: number | null): Viaje | null {
  if (t === null) return null;
  return viajes.find((v) => v.desde <= t && t <= v.hasta) ?? null;
}
