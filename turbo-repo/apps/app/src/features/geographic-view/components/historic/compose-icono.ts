"use client";

// Cada síntoma del recorrido es UNA imagen: un círculo con fondo, borde fino
// gris y sombra suave, el ícono del síntoma y, en la esquina, el de su
// condición (que da el color). Un síntoma de sin señal lleva además, detrás
// del círculo hacia la derecha, una píldora con cuánto duró. Así cada
// marcador se dibuja completo antes que el siguiente. Un grupo lleva un
// círculo detrás, como una pila. Se dibuja a 144 px de alto para verse
// nítido al reducirlo.
//
// El tema va por el mapa, no por la página: sobre un mapa oscuro (satélite,
// híbrido, oscuro) el marcador es claro; sobre uno claro, oscuro, con los
// íconos del síntoma pasados a claro para que se lean.
import { useEffect, useState } from "react";
import type { SintomaPunto } from "../layers/symptom_layer";

const TEMA = {
  // bg-white/95, border-gray-300, texto gray-700
  claro: {
    fondo: "rgba(255,255,255,0.95)",
    borde: "#d1d5db",
    texto: "#374151",
  },
  // bg-gray-800/95, border-gray-600, texto gray-200
  oscuro: {
    fondo: "rgba(31,41,55,0.95)",
    borde: "#4b5563",
    texto: "#e5e7eb",
  },
};

type Colores = (typeof TEMA)["claro"];

/** Los estilos de mapa con fondo oscuro: sobre ellos, marcadores claros. */
const MAPAS_OSCUROS = new Set(["satellite", "hybrid", "dark"]);

/** Si el marcador va oscuro: solo sobre un mapa claro, para contrastar. */
export function marcadorOscuro(estiloMapa: string): boolean {
  return !MAPAS_OSCUROS.has(estiloMapa);
}

/** La imagen compuesta de un marcador, con su tamaño (ALTO de alto). */
export type ImagenMarcador = { url: string; width: number; height: number };

/** alto de la imagen: el círculo y, arriba y abajo, sus insignias */
export const ALTO = 144;
/** el centro del círculo principal dentro de la imagen (ahí va el punto) */
export const CENTRO = { x: 60, y: 76 };
const RADIO = 50;
/**
 * La imagen se muestra a ~34 px de alto (symptom_layer): 4 px aquí son ~1 px
 * en pantalla, un borde fino.
 */
const BORDE = 4;
/** ~11 px en pantalla, como el texto de las píldoras */
const FUENTE = "600 40px Inter, system-ui, sans-serif";
const ALTO_PILDORA = 76;

/** Lo que identifica una imagen: se compone una vez por combinación. */
export function claveImagen(
  p: Pick<
    SintomaPunto,
    "icono" | "condicion" | "nivel" | "cantidad" | "etiqueta"
  >,
  oscuro: boolean
): string {
  return [
    oscuro ? "oscuro" : "claro",
    p.icono.url,
    p.condicion?.url ?? "",
    p.nivel,
    p.cantidad > 1 ? `grupo${Math.min(p.cantidad, 100)}` : "solo",
    p.etiqueta ?? "",
  ].join("|");
}

/**
 * Un SVG de ícono pasado a claro para un fondo oscuro: el gris oscuro de los
 * íconos (gray-700) a gray-200, y su blanco (letras, rellenos) a gray-800.
 * Lo demás (acentos, grises claros) queda igual.
 */
export function svgParaFondoOscuro(svg: string): string {
  const temporal = "__GRIS_CLARO__";
  return svg
    .replaceAll(/#374151/gi, temporal)
    .replaceAll(/"(white|#fff|#ffffff)"/gi, '"#1F2937"')
    .replaceAll(temporal, "#E5E7EB");
}

const imagenes = new Map<string, Promise<HTMLImageElement | null>>();

function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    const img = new Image();
    img.onload = () => resolver(img);
    // una imagen rota no impide dibujar el marcador: queda sin ese ícono
    img.onerror = () => resolver(null);
    img.src = src;
  });
}

async function svgClaro(url: string): Promise<HTMLImageElement | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return cargarImagen(url);
    const svg = svgParaFondoOscuro(await r.text());
    return cargarImagen(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    );
  } catch {
    return cargarImagen(url);
  }
}

/** Un ícono, cacheado; `claro` lo pasa a claro si es un SVG. */
function cargar(url: string, claro = false): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const esSvg = url.split("?")[0]?.toLowerCase().endsWith(".svg") ?? false;
  const pasar = claro && esSvg;
  const clave = `${pasar ? "claro" : "orig"}|${url}`;
  let p = imagenes.get(clave);
  if (!p) {
    p = pasar ? svgClaro(url) : cargarImagen(url);
    imagenes.set(clave, p);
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

/** Una forma con el fondo, la sombra suave y el borde fino. */
function rellenar(
  ctx: CanvasRenderingContext2D,
  forma: () => void,
  colores: Colores
) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.25)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  forma();
  ctx.fillStyle = colores.fondo;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = BORDE;
  ctx.strokeStyle = colores.borde;
  ctx.stroke();
}

function circulo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  colores: Colores
) {
  rellenar(ctx, () => ctx.arc(x, y, r - BORDE / 2, 0, Math.PI * 2), colores);
}

/** Ancho de la imagen: el círculo y, si hay etiqueta, su píldora. */
function anchoImagen(
  ctx: CanvasRenderingContext2D,
  etiqueta?: string | null
): number {
  if (!etiqueta) return ALTO;
  ctx.font = FUENTE;
  const texto = Math.ceil(ctx.measureText(etiqueta).width);
  return CENTRO.x + RADIO + 18 + texto + 34;
}

/** La píldora con la duración, detrás del círculo hacia la derecha. */
function pildora(
  ctx: CanvasRenderingContext2D,
  etiqueta: string,
  ancho: number,
  colores: Colores
) {
  const y = CENTRO.y - ALTO_PILDORA / 2;
  const w = ancho - CENTRO.x - 8;
  rellenar(
    ctx,
    () => ctx.roundRect(CENTRO.x, y, w, ALTO_PILDORA, ALTO_PILDORA / 2),
    colores
  );
  ctx.font = FUENTE;
  ctx.fillStyle = colores.texto;
  ctx.textBaseline = "middle";
  ctx.fillText(etiqueta, CENTRO.x + RADIO + 18, CENTRO.y + 2);
}

function dibujarEn(
  ctx: CanvasRenderingContext2D,
  p: Pick<SintomaPunto, "cantidad" | "etiqueta">,
  ancho: number,
  sintoma: HTMLImageElement | null,
  condicion: HTMLImageElement | null,
  oscuro: boolean
) {
  const colores = oscuro ? TEMA.oscuro : TEMA.claro;
  if (p.etiqueta) pildora(ctx, p.etiqueta, ancho, colores);
  // un grupo: otro círculo detrás, hacia abajo a la izquierda
  if (p.cantidad > 1) circulo(ctx, CENTRO.x - 6, CENTRO.y + 6, RADIO, colores);
  circulo(ctx, CENTRO.x, CENTRO.y, RADIO, colores);
  // el ícono del síntoma, con sus proporciones, con aire dentro del borde
  if (sintoma)
    encajar(ctx, sintoma, CENTRO.x, CENTRO.y, (RADIO - BORDE) * 1.55);
  // la condición, en su esquina, grande para leerse
  const bx = CENTRO.x + 40;
  const by = CENTRO.y - 40;
  circulo(ctx, bx, by, 32, colores);
  if (condicion) encajar(ctx, condicion, bx, by, 48);
  // un grupo dice cuántos síntomas junta; el ícono es el del peor
  if (p.cantidad > 1) cuenta(ctx, p.cantidad, colores);
}

/** La insignia con cuántos síntomas hay juntos, abajo a la derecha. */
function cuenta(ctx: CanvasRenderingContext2D, n: number, colores: Colores) {
  const texto = n > 99 ? "99+" : String(n);
  ctx.font = FUENTE;
  const w = Math.max(48, Math.ceil(ctx.measureText(texto).width) + 24);
  const h = 44;
  const x = CENTRO.x + 40 - w / 2;
  const y = CENTRO.y + 40 - h / 2;
  rellenar(ctx, () => ctx.roundRect(x, y, w, h, h / 2), colores);
  ctx.fillStyle = colores.texto;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, x + w / 2, y + h / 2 + 2);
  ctx.textAlign = "start";
}

async function componer(
  p: SintomaPunto,
  oscuro: boolean
): Promise<ImagenMarcador | null> {
  const [sintoma, condicion] = await Promise.all([
    // sobre un marcador oscuro, el ícono del síntoma se pasa a claro; el de
    // la condición tiene su color y queda igual
    cargar(p.icono.url, oscuro),
    cargar(p.condicion?.url ?? ""),
  ]);
  const lienzo = document.createElement("canvas");
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  const ancho = anchoImagen(ctx, p.etiqueta);
  lienzo.width = ancho;
  lienzo.height = ALTO;
  dibujarEn(ctx, p, ancho, sintoma, condicion, oscuro);
  return { url: lienzo.toDataURL("image/png"), width: ancho, height: ALTO };
}

/**
 * Las imágenes de los marcadores: se componen al aparecer y se recuerdan. Un
 * marcador sin imagen todavía no se dibuja (es cosa de un instante).
 */
export function useImagenesSintomas<P extends SintomaPunto>(
  puntos: P[],
  oscuro: boolean
) {
  const [listas, setListas] = useState<Map<string, ImagenMarcador>>(
    () => new Map()
  );
  useEffect(() => {
    let vivo = true;
    const faltan = new Map<string, P>();
    for (const p of puntos) {
      const k = claveImagen(p, oscuro);
      if (!listas.has(k)) faltan.set(k, p);
    }
    if (faltan.size === 0) return;
    void Promise.all(
      [...faltan].map(async ([k, p]) => [k, await componer(p, oscuro)] as const)
    ).then((hechas) => {
      if (!vivo) return;
      setListas((prev) => {
        const sig = new Map(prev);
        for (const [k, img] of hechas) if (img) sig.set(k, img);
        return sig;
      });
    });
    return () => {
      vivo = false;
    };
  }, [puntos, listas, oscuro]);
  return listas;
}
