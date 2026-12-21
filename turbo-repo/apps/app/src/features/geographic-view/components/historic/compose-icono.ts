"use client";

// Cada síntoma del recorrido es UNA imagen: el círculo con el aro de su
// condición, el ícono del síntoma y, en la esquina, el de la condición. Así
// cada marcador se dibuja completo antes que el siguiente (en capas
// separadas todos los círculos quedaban abajo y todos los íconos arriba, y
// los vecinos se veían "pegados"). Un grupo lleva un círculo detrás, como
// una pila. Se dibuja a 128 px para verse nítido y legible al reducirlo.
import { useEffect, useState } from "react";
import type { SintomaPunto } from "../layers/symptom_layer";

/** El aro del círculo, por nivel: el color de la condición. */
const COLOR_NIVEL: Record<number, string> = {
  0: "#0d9488",
  1: "#eab308",
  2: "#f97316",
  3: "#ef4444",
  4: "#000000",
};

const LADO = 128;
/** el centro del círculo principal dentro de la imagen (ahí va el punto) */
export const CENTRO = { x: 60, y: 68 };
const RADIO = 50;
const ARO = 7;

/** Lo que identifica una imagen: se compone una vez por combinación. */
export function claveImagen(
  p: Pick<SintomaPunto, "icono" | "condicion" | "nivel" | "cantidad">
): string {
  return [
    p.icono.url,
    p.condicion?.url ?? "",
    p.nivel,
    p.cantidad > 1 ? "grupo" : "solo",
  ].join("|");
}

const imagenes = new Map<string, Promise<HTMLImageElement | null>>();
function cargar(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  let p = imagenes.get(url);
  if (!p) {
    p = new Promise((resolver) => {
      const img = new Image();
      img.onload = () => resolver(img);
      // una imagen rota no impide dibujar el marcador: queda sin ese ícono
      img.onerror = () => resolver(null);
      img.src = url;
    });
    imagenes.set(url, p);
  }
  return p;
}

/** Dibuja la imagen entera, sin deformarla, dentro de un cuadro de `max`. */
function encajar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  max: number
) {
  const ancho = img.naturalWidth || max;
  const alto = img.naturalHeight || max;
  const escala = max / Math.max(ancho, alto);
  const w = ancho * escala;
  const h = alto * escala;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

function circulo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  aro: string,
  grosor: number
) {
  ctx.save();
  // una sombra suave lo separa del mapa (satélite, calles, otros marcadores)
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  const fondo = ctx.createLinearGradient(x, y - r, x, y + r);
  fondo.addColorStop(0, "#ffffff");
  fondo.addColorStop(1, "#e5e7eb");
  ctx.fillStyle = fondo;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = grosor;
  ctx.strokeStyle = aro;
  ctx.stroke();
}

function dibujarEn(
  ctx: CanvasRenderingContext2D,
  p: Pick<SintomaPunto, "nivel" | "cantidad">,
  sintoma: HTMLImageElement | null,
  condicion: HTMLImageElement | null
) {
  const aro = COLOR_NIVEL[p.nivel] ?? COLOR_NIVEL[0];
  // un grupo: otro círculo detrás, hacia abajo a la izquierda
  if (p.cantidad > 1) circulo(ctx, CENTRO.x - 6, CENTRO.y + 6, RADIO, aro, ARO);
  circulo(ctx, CENTRO.x, CENTRO.y, RADIO, aro, ARO);
  // el ícono del síntoma, con sus proporciones, dentro del aro con aire
  if (sintoma) encajar(ctx, sintoma, CENTRO.x, CENTRO.y, (RADIO - ARO) * 1.6);
  // la condición, en su esquina, con un círculo propio
  const bx = CENTRO.x + 38;
  const by = CENTRO.y - 38;
  circulo(ctx, bx, by, 25, aro, 5);
  if (condicion) encajar(ctx, condicion, bx, by, 36);
}

async function componer(p: SintomaPunto): Promise<string | null> {
  const [sintoma, condicion] = await Promise.all([
    cargar(p.icono.url),
    cargar(p.condicion?.url ?? ""),
  ]);
  const lienzo = document.createElement("canvas");
  lienzo.width = LADO;
  lienzo.height = LADO;
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  dibujarEn(ctx, p, sintoma, condicion);
  return lienzo.toDataURL("image/png");
}

/**
 * Las imágenes de los marcadores: se componen al aparecer y se recuerdan. Un
 * marcador sin imagen todavía no se dibuja (es cosa de un instante).
 */
export function useImagenesSintomas<P extends SintomaPunto>(puntos: P[]) {
  const [listas, setListas] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let vivo = true;
    const faltan = new Map<string, P>();
    for (const p of puntos) {
      const k = claveImagen(p);
      if (!listas.has(k)) faltan.set(k, p);
    }
    if (faltan.size === 0) return;
    void Promise.all(
      [...faltan].map(async ([k, p]) => [k, await componer(p)] as const)
    ).then((hechas) => {
      if (!vivo) return;
      setListas((prev) => {
        const sig = new Map(prev);
        for (const [k, url] of hechas) if (url) sig.set(k, url);
        return sig;
      });
    });
    return () => {
      vivo = false;
    };
  }, [puntos, listas]);
  return listas;
}
