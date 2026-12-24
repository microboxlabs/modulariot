// La reproducción de Histórico: dónde estaba el vehículo en un instante
// (interpolado entre los dos pulsos que lo rodean, para que se mueva suave),
// y dónde no hubo señal.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isLate } from "../../utils/frame-delays";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";

/**
 * Sin el síntoma "Pérdida de señal" de la organización (o sin permiso para
 * leerlo), más de esto entre dos pulsos es un hueco.
 */
export const HUECO_MS_POR_DEFECTO = 5 * 60 * 1000;

/**
 * Si entre un pulso (en ta) y el siguiente (en tb) se perdió la señal: más
 * tiempo que el umbral. Solo tiempo: a 90 km/h, un minuto ya es 1,5 km.
 */
export function esHueco(ta: number, tb: number, umbralMs: number): boolean {
  return tb - ta > umbralMs;
}

/** Un tramo sin señal: sus dos extremos, su punto medio y cuánto duró. */
export type Hueco = {
  desde: [number, number];
  hasta: [number, number];
  mitad: [number, number];
  minutos: number;
  /** cuándo empezó y terminó el silencio (ms) */
  desdeMs: number;
  hastaMs: number;
};

/**
 * El recorrido partido donde no hubo señal: los tramos continuos (que se
 * dibujan como trayecto) y los huecos entre ellos (que no se inventan).
 */
export function partirEnHuecos(
  pulsos: HistoricSignal[],
  tiempos: number[],
  umbralMs: number = HUECO_MS_POR_DEFECTO
): {
  tramos: [number, number][][];
  /** por cada punto de cada tramo: si ese pulso llegó tarde (isLate) */
  tardios: boolean[][];
  /** por cada punto de cada tramo: su instante (ms) */
  instantes: number[][];
  huecos: Hueco[];
} {
  const tramos: [number, number][][] = [];
  const tardios: boolean[][] = [];
  const instantes: number[][] = [];
  const huecos: Hueco[] = [];
  let ts: number[] = [];
  let actual: [number, number][] = [];
  let tarde: boolean[] = [];
  pulsos.forEach((p, i) => {
    const punto: [number, number] = [p.longitude, p.latitude];
    const previo = pulsos[i - 1];
    if (previo && esHueco(tiempos[i - 1], tiempos[i], umbralMs)) {
      tramos.push(actual);
      tardios.push(tarde);
      instantes.push(ts);
      const desde: [number, number] = [previo.longitude, previo.latitude];
      huecos.push({
        desde,
        hasta: punto,
        mitad: [(desde[0] + punto[0]) / 2, (desde[1] + punto[1]) / 2],
        minutos: Math.round((tiempos[i] - tiempos[i - 1]) / 60000),
        desdeMs: tiempos[i - 1],
        hastaMs: tiempos[i],
      });
      actual = [];
      tarde = [];
      ts = [];
    }
    actual.push(punto);
    tarde.push(isLate(p));
    ts.push(tiempos[i]);
  });
  tramos.push(actual);
  tardios.push(tarde);
  instantes.push(ts);
  // los de un solo punto no dibujan línea
  const conLinea = tramos.map((t) => t.length > 1);
  return {
    tramos: tramos.filter((_, k) => conLinea[k]),
    tardios: tardios.filter((_, k) => conLinea[k]),
    instantes: instantes.filter((_, k) => conLinea[k]),
    huecos,
  };
}

/** "23 min" o "2 h 05 min". */
export function duracionHueco(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  return `${h} h ${String(minutos % 60).padStart(2, "0")} min`;
}

/** Segundos del recorrido por segundo real. */
export const VELOCIDADES = [1, 10, 60, 300, 900] as const;
export type Velocidad = (typeof VELOCIDADES)[number];

/** El vehículo en un instante: lo que dibuja el pin del camión. */
export type PuntoVehiculo = {
  assetid: string;
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  timestamp: string;
  location: string;
  /** en un hueco: los minutos que lleva sin señal (null con señal) */
  sinSenal: number | null;
};

/** Rumbo (grados desde el norte, horario) de a hacia b. */
export function rumbo(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const rad = Math.PI / 180;
  const f1 = a.latitude * rad;
  const f2 = b.latitude * rad;
  const dl = (b.longitude - a.longitude) * rad;
  const y = Math.sin(dl) * Math.cos(f2);
  const x =
    Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (((Math.atan2(y, x) / rad) % 360) + 360) % 360;
}

/** El índice del último pulso en o antes de t (-1 si t es anterior a todos). */
export function pulsoAnterior(tiempos: number[], t: number): number {
  let lo = 0;
  let hi = tiempos.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tiempos[mid] <= t) {
      res = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return res;
}

/**
 * Dónde estaba el vehículo en t: entre dos pulsos, la mezcla lineal de sus
 * coordenadas, mirando de uno al otro; antes del primero o tras el último,
 * ese pulso.
 */
export function posicionEn(
  pulsos: HistoricSignal[],
  tiempos: number[],
  t: number,
  umbralMs: number = HUECO_MS_POR_DEFECTO
): PuntoVehiculo | null {
  if (pulsos.length === 0) return null;
  const i = Math.max(pulsoAnterior(tiempos, t), 0);
  const a = pulsos[i];
  const b = pulsos[i + 1];
  const base = {
    assetid: a.assetid,
    location: a.location,
    timestamp: new Date(Math.max(t, tiempos[0])).toISOString(),
    sinSenal: null,
  };
  if (!b || t <= tiempos[i]) {
    return {
      ...base,
      latitude: a.latitude,
      longitude: a.longitude,
      heading: Number(a.heading) || 0,
      speed: a.speed,
    };
  }
  // sin señal no se sabe por dónde fue: queda en el último pulso, en gris
  if (esHueco(tiempos[i], tiempos[i + 1], umbralMs)) {
    return {
      ...base,
      latitude: a.latitude,
      longitude: a.longitude,
      heading: Number(a.heading) || 0,
      speed: a.speed,
      sinSenal: Math.floor((t - tiempos[i]) / 60000),
    };
  }
  const f = Math.min(1, (t - tiempos[i]) / (tiempos[i + 1] - tiempos[i] || 1));
  const mueve = a.latitude !== b.latitude || a.longitude !== b.longitude;
  return {
    ...base,
    latitude: a.latitude + (b.latitude - a.latitude) * f,
    longitude: a.longitude + (b.longitude - a.longitude) * f,
    heading: mueve ? rumbo(a, b) : Number(a.heading) || 0,
    speed: a.speed,
  };
}

/**
 * El cabezal de reproducción: un instante (ms) que, reproduciendo, avanza
 * `velocidad` segundos por segundo real dentro de [desde, hasta] y se detiene
 * al llegar al final.
 */
export function useReproduccion(desde: number, hasta: number) {
  const [t, setT] = useState(hasta);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [velocidad, setVelocidad] = useState<Velocidad>(60);
  const tRef = useRef(t);
  tRef.current = t;

  // la ventana cambió: el cabezal queda dentro
  useEffect(() => {
    setT((prev) => Math.min(Math.max(prev, desde), hasta));
  }, [desde, hasta]);

  useEffect(() => {
    if (!reproduciendo) return;
    let previo = performance.now();
    let id = requestAnimationFrame(function paso(ahora) {
      const siguiente = tRef.current + (ahora - previo) * velocidad;
      previo = ahora;
      if (siguiente >= hasta) {
        setT(hasta);
        setReproduciendo(false);
        return;
      }
      setT(siguiente);
      id = requestAnimationFrame(paso);
    });
    return () => cancelAnimationFrame(id);
  }, [reproduciendo, velocidad, hasta]);

  const pausar = useCallback(() => setReproduciendo(false), []);

  const alternar = useCallback(() => {
    // desde el final, play vuelve a empezar
    if (!reproduciendo && tRef.current >= hasta) setT(desde);
    setReproduciendo((r) => !r);
  }, [reproduciendo, hasta, desde]);

  // el mismo objeto mientras nada cambie: la línea de tiempo (memo) no se
  // redibuja por renders del mapa (zoom, hover)
  return useMemo(
    () => ({
      t,
      setT,
      reproduciendo,
      alternar,
      pausar,
      velocidad,
      setVelocidad,
    }),
    [t, reproduciendo, alternar, pausar, velocidad]
  );
}
