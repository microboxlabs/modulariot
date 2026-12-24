"use client";

// Las capas de Histórico que se pueden apagar y ordenar (para ver cuál pesa):
// todas van en deck.gl (camión, síntomas, sin señal y ruta), así que se
// ordenan arrastrando y se apagan. La elección se recuerda en este navegador.
import { useCallback, useEffect, useState } from "react";

export type CapaDibujo = "camion" | "sintomas" | "sinSenal" | "ruta";
/** Todas se dibujan en deck.gl: todas se ordenan y apagan. */
export type CapaHistorico = CapaDibujo;

/** De arriba hacia abajo: la primera se dibuja encima de las demás. */
export const ORDEN_POR_DEFECTO: CapaDibujo[] = [
  "camion",
  "sintomas",
  "sinSenal",
  "ruta",
];

const CLAVE = "geographic-view:historic-layers";

/** Las capas en el orden en que se dibujan (la última queda encima). */
export function enOrdenDeDibujo<T>(
  porId: Record<CapaDibujo, T[]>,
  orden: CapaDibujo[]
): T[] {
  return [...orden].reverse().flatMap((id) => porId[id] ?? []);
}

function entre(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max);
}

/**
 * Pone `id` en la posición `indice` de la lista final (0 = arriba del todo,
 * la última = abajo del todo): cae en el espacio entre dos filas, al inicio o
 * al final, sin intercambiarse con ninguna.
 */
export function moverA(
  orden: CapaDibujo[],
  id: CapaDibujo,
  indice: number
): CapaDibujo[] {
  const sin = orden.filter((c) => c !== id);
  sin.splice(entre(indice, 0, sin.length), 0, id);
  return sin;
}

/** A qué posición cae una fila arrastrada `dy` píxeles desde `desde`. */
export function destinoArrastre(
  desde: number,
  dy: number,
  alto: number,
  total: number
): number {
  if (alto <= 0) return desde;
  return entre(desde + Math.round(dy / alto), 0, total - 1);
}

/**
 * Cuánto se corre la fila `j` para abrir el espacio donde caerá la
 * arrastrada: las que quedan entre su lugar y el destino suben o bajan una
 * fila; las demás no se mueven.
 */
export function desplazamiento(
  j: number,
  desde: number,
  destino: number,
  alto: number
): number {
  if (j === desde) return 0;
  if (desde < destino && j > desde && j <= destino) return -alto;
  if (destino < desde && j >= destino && j < desde) return alto;
  return 0;
}

/** Lo guardado, saneado: solo capas conocidas, completas y sin repetir. */
export function ordenValido(guardado: unknown): CapaDibujo[] {
  if (!Array.isArray(guardado)) return ORDEN_POR_DEFECTO;
  const conocidas = guardado.filter((c): c is CapaDibujo =>
    ORDEN_POR_DEFECTO.includes(c as CapaDibujo)
  );
  const unicas = [...new Set(conocidas)];
  return [...unicas, ...ORDEN_POR_DEFECTO.filter((c) => !unicas.includes(c))];
}

type Guardado = { orden: CapaDibujo[]; apagadas: CapaHistorico[] };

function leer(): Guardado {
  try {
    const crudo = globalThis.localStorage?.getItem(CLAVE);
    if (crudo) {
      const g = JSON.parse(crudo) as Partial<Guardado>;
      const apagadas = (Array.isArray(g.apagadas) ? g.apagadas : []).filter(
        (c): c is CapaHistorico =>
          ["camion", "sintomas", "ruta", "sinSenal"].includes(c)
      );
      return { orden: ordenValido(g.orden), apagadas };
    }
  } catch {
    // dato roto o sin almacenamiento: lo de siempre
  }
  return { orden: ORDEN_POR_DEFECTO, apagadas: [] };
}

export function useCapasHistorico() {
  const [estado, setEstado] = useState<Guardado>({
    orden: ORDEN_POR_DEFECTO,
    apagadas: [],
  });
  useEffect(() => setEstado(leer()), []);
  const guardar = useCallback((sig: Guardado) => {
    setEstado(sig);
    try {
      globalThis.localStorage?.setItem(CLAVE, JSON.stringify(sig));
    } catch {
      // vale solo para esta visita
    }
  }, []);
  const alternar = useCallback(
    (id: CapaHistorico) =>
      guardar({
        ...estado,
        apagadas: estado.apagadas.includes(id)
          ? estado.apagadas.filter((c) => c !== id)
          : [...estado.apagadas, id],
      }),
    [estado, guardar]
  );
  const reordenar = useCallback(
    (orden: CapaDibujo[]) => guardar({ ...estado, orden: ordenValido(orden) }),
    [estado, guardar]
  );
  return {
    orden: estado.orden,
    visible: (id: CapaHistorico) => !estado.apagadas.includes(id),
    alternar,
    reordenar,
  };
}

const CLAVE_PANEL = "geographic-view:historic-layers-panel";

/** Si el panel de capas junto a la línea de tiempo se ve (recordado). */
export function usePanelCapas(): [boolean, (ver: boolean) => void] {
  const [ver, setVer] = useState(true);
  useEffect(() => {
    try {
      if (globalThis.localStorage?.getItem(CLAVE_PANEL) === "0") setVer(false);
    } catch {
      // sin almacenamiento: visible
    }
  }, []);
  const cambiar = useCallback((sig: boolean) => {
    setVer(sig);
    try {
      globalThis.localStorage?.setItem(CLAVE_PANEL, sig ? "1" : "0");
    } catch {
      // vale solo para esta visita
    }
  }, []);
  return [ver, cambiar];
}
