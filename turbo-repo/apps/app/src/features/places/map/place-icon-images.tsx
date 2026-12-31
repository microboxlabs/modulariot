"use client";

// Los iconos del registro (los que ofrece el picker) como imágenes, para
// dibujarlos en los badges del mapa: son componentes de React que se cargan
// al usarlos y un canvas necesita algo ya cargado. Mientras tanto el badge
// lleva los trazos de place-name-icons.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { ICON_REGISTRY } from "@/features/common/components/icon-picker-dropdown/icon-registry";
import { claveIcono } from "../ui/icons";
import type { ItemNombre } from "./place-labels";

/** Lado de la imagen: de sobra para el icono del badge en pantallas 2×. */
const LADO = 64;

const imagenes = new Map<string, HTMLImageElement>();
/** Los ya pedidos, también los que fallaron: no se vuelven a pedir. */
const pedidos = new Set<string>();
const oyentes = new Set<() => void>();
let version = 0;

const suscribir = (alCambiar: () => void) => {
  oyentes.add(alCambiar);
  return () => {
    oyentes.delete(alCambiar);
  };
};
const leerVersion = () => version;

/** Imagen del icono si ya cargó; sin icono elegido no hay (va el de siempre). */
export function imagenDeIcono(
  icono: string | null | undefined
): HTMLImageElement | undefined {
  return icono ? imagenes.get(claveIcono(icono)) : undefined;
}

/** El SVG que dibuja el componente, con tamaño propio (un <img> lo necesita). */
async function svgDeIcono(clave: string): Promise<string | null> {
  const entrada = ICON_REGISTRY[clave];
  if (!entrada) return null;
  const { default: Icono } = await entrada.load();
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  try {
    flushSync(() => raiz.render(<Icono />));
    const svg = caja.querySelector("svg");
    if (!svg) return null;
    svg.setAttribute("width", String(LADO));
    svg.setAttribute("height", String(LADO));
    return new XMLSerializer().serializeToString(svg);
  } finally {
    raiz.unmount();
  }
}

async function cargarIcono(clave: string): Promise<void> {
  if (pedidos.has(clave)) return;
  pedidos.add(clave);
  try {
    const svg = await svgDeIcono(clave);
    if (!svg) return;
    const img = new Image();
    img.onload = () => {
      imagenes.set(clave, img);
      version += 1;
      for (const avisar of oyentes) avisar();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    // sin el icono, el badge sigue con los trazos por defecto
  }
}

/**
 * Carga los iconos de los badges y vuelve a dibujar cuando llegan. El número
 * cambia con cada icono cargado: va en las dependencias de las capas.
 */
export function useIconosBadges(items: ItemNombre[]): number {
  const claves = useMemo(
    () =>
      [
        ...new Set(
          items.flatMap((i) =>
            i.icon && !i.sinIcono ? [String(claveIcono(i.icon))] : []
          )
        ),
      ]
        .sort((a, b) => a.localeCompare(b))
        .join("|"),
    [items]
  );
  useEffect(() => {
    if (!claves) return;
    for (const clave of claves.split("|")) void cargarIcono(clave);
  }, [claves]);
  return useSyncExternalStore(suscribir, leerVersion, leerVersion);
}
