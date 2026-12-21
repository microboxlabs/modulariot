// Dónde va la línea de tiempo de Histórico (flotante, a lo ancho o acoplada
// bajo el mapa). La elección se recuerda en este navegador.
import { useEffect, useState } from "react";
import type { ModoLinea } from "./historic-timeline";

const CLAVE = "geographic-view:historic-timeline-layout";
const MODOS: ModoLinea[] = ["flotante", "ancho", "acoplada"];

export function useModoLinea(): [ModoLinea, (modo: ModoLinea) => void] {
  const [modo, setModo] = useState<ModoLinea>("flotante");
  useEffect(() => {
    try {
      const guardado = globalThis.localStorage?.getItem(CLAVE);
      if (guardado && MODOS.includes(guardado as ModoLinea))
        setModo(guardado as ModoLinea);
    } catch {
      // sin almacenamiento: el de siempre
    }
  }, []);
  const cambiar = (siguiente: ModoLinea) => {
    setModo(siguiente);
    try {
      globalThis.localStorage?.setItem(CLAVE, siguiente);
    } catch {
      // sin almacenamiento: vale solo para esta visita
    }
  };
  return [modo, cambiar];
}
