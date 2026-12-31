import { IconLayer, type IconLayerProps } from "deck.gl";
import type { LayersList } from "@deck.gl/core";
import type { ItemNombre } from "./place-labels";
import { trazosDeIcono } from "./place-name-icons";
import { imagenDeIcono } from "./place-icon-images";
import { agruparConInteriores } from "./geofence-lod";
import {
  centroDeAnclas,
  empaquetarChips,
  zoomParaSeparar,
  type Pagina,
} from "./badge-layout";
import type { LatLon } from "../places.types";
import { textosLugares, type TextosLugares } from "../i18n/places-i18n";

// Badges de nombres de las geocercas sobre el mapa (deck.gl IconLayer).
//
// Las imágenes de los badges se dibujan aquí y se juntan en atlas propios,
// con su mapa de posiciones, de forma sincrónica. No se usa el empaquetado
// automático de deck.gl: carga cada imagen de forma asíncrona en una
// textura que solo crece y, con muchos badges, las posiciones y la textura
// se desfasan (textos cortados o el nombre de otro lugar).

export type TemaChip = "dia" | "noche";

const TEMAS: Record<TemaChip, { texto: string; fondo: string; borde: string }> =
  {
    dia: { texto: "#111827", fondo: "#ffffff", borde: "#E5E7EB" },
    noche: { texto: "#F9FAFB", fondo: "#1F2937", borde: "#374151" },
  };

/** Mapas oscuros → chip gray-800; mapas claros → chip blanco. */
export function temaChipMapa(style: string): TemaChip {
  if (style === "dark" || style === "satellite" || style === "hybrid") {
    return "noche";
  }
  return "dia";
}

const COLOR_ICONO_DEF = "#1C64F2";
/** Badge resaltado (hover en la lista): azul del sistema, borde blanco. */
const RESALTADO = { texto: "#FFFFFF", fondo: "#1C64F2", borde: "#FFFFFF" };
/** El badge resaltado se ve un poco más grande. */
const ESCALA_RESALTADO = 1.15;
const CHIP_H = 24;
const PAD_L = 4;
const ICON = 16;
const GAP = 4;
const PAD_R = 8;
/** Ancho máximo del texto: un nombre más largo sigue en otra línea. */
const MAX_TEXT = 168;
/** Alto de cada línea del nombre y margen arriba/abajo con varias. */
const LINEA_H = 15;
const PAD_V_NOMBRE = 4;
/** Densidad 2×: nítido en retina con imágenes chicas. */
const DPR = 2;

/** Imagen de un badge, en píxeles de textura; `size` = alto en pantalla. */
export type Chip = {
  key: string;
  canvas: HTMLCanvasElement | null;
  width: number;
  height: number;
  size: number;
};

const chipCache = new Map<string, Chip>();

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function colorIcono(color: string): string {
  return /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(color)
    ? color
    : COLOR_ICONO_DEF;
}

/** Una palabra más ancha que `max`, partida en trozos que caben. */
function partirPalabra(
  ancho: (t: string) => number,
  palabra: string,
  max: number
): string[] {
  const trozos: string[] = [];
  let actual = "";
  for (const c of palabra) {
    if (actual && ancho(actual + c) > max) {
      trozos.push(actual);
      actual = c;
    } else actual += c;
  }
  if (actual) trozos.push(actual);
  return trozos;
}

/**
 * El nombre completo en líneas de hasta `max` de ancho (por palabras; una
 * palabra más ancha que eso se parte). Nunca se recorta.
 */
export function lineasDeNombre(
  ancho: (t: string) => number,
  nombre: string,
  max = MAX_TEXT
): string[] {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const junto = actual ? `${actual} ${palabra}` : palabra;
    if (ancho(junto) <= max) {
      actual = junto;
      continue;
    }
    if (actual) lineas.push(actual);
    const trozos =
      ancho(palabra) > max ? partirPalabra(ancho, palabra, max) : [palabra];
    actual = trozos.pop() ?? "";
    lineas.push(...trozos);
  }
  if (actual) lineas.push(actual);
  return lineas.length > 0 ? lineas : [""];
}

/** Alto del badge de un nombre: el de siempre con una línea; si no, más. */
export function altoNombre(lineas: number): number {
  return lineas <= 1 ? CHIP_H : PAD_V_NOMBRE * 2 + lineas * LINEA_H;
}

/** Icono del lugar (trazos de 24×24) escalado a `tam` en (x, y). */
function dibujarIcono(
  ctx: CanvasRenderingContext2D,
  icono: string,
  color: string,
  x: number,
  y: number,
  tam: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(tam / 24, tam / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (typeof Path2D === "function") {
    for (const d of trazosDeIcono(icono)) ctx.stroke(new Path2D(d));
  }
  ctx.restore();
}

/** Icono del registro (el elegido en el picker), teñido del color dado. */
function dibujarImagenIcono(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  color: string,
  x: number,
  y: number,
  tam: number
) {
  const tinte = document.createElement("canvas").getContext("2d");
  if (!tinte) return;
  const lado = Math.round(tam * DPR);
  tinte.canvas.width = lado;
  tinte.canvas.height = lado;
  tinte.drawImage(img, 0, 0, lado, lado);
  // el color reemplaza al del SVG solo donde hay trazo o relleno
  tinte.globalCompositeOperation = "source-in";
  tinte.fillStyle = color;
  tinte.fillRect(0, 0, lado, lado);
  ctx.drawImage(tinte.canvas, x, y, tam, tam);
}

/** Canvas listo para dibujar en coordenadas de pantalla (w × h). */
function lienzo(w: number, h: number, ctx: CanvasRenderingContext2D) {
  const canvas = ctx.canvas;
  canvas.width = Math.round(w * DPR);
  canvas.height = Math.round(h * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}

/** Sin canvas (p. ej. en pruebas) no se cachea: luego se dibuja de verdad. */
function chipSinCanvas(key: string, wCss: number, hCss: number): Chip {
  return {
    key,
    canvas: null,
    width: Math.round(wCss * DPR),
    height: Math.round(hCss * DPR),
    size: hCss,
  };
}

/** Identifica la imagen de un badge: mismo texto, color, icono y tema. */
export function claveChip(
  item: ItemNombre,
  tema: TemaChip = "noche",
  resaltado = false
): string {
  const fontSize = item.inner ? 12 : 13;
  // cuando el icono elegido termina de cargar es otra imagen
  const cargado = imagenDeIcono(item.icon) ? "+" : "";
  const icono = item.sinIcono ? "-" : `${item.icon}${cargado}`;
  return `${item.name}|${item.color}|${icono}|${fontSize}|${tema}|${resaltado}`;
}

/** Badge de un lugar según el estilo del mapa: día claro / noche gray-800. */
export function chipEtiqueta(
  item: ItemNombre,
  tema: TemaChip = "noche",
  resaltado = false
): Chip {
  const key = claveChip(item, tema, resaltado);
  const hit = chipCache.get(key);
  if (hit) return hit;

  const fontSize = item.inner ? 12 : 13;
  const font = `300 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
  // sin icono, el nombre lleva el mismo margen a ambos lados
  const textoX = item.sinIcono ? PAD_R : PAD_L + ICON + GAP;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return chipSinCanvas(key, textoX + PAD_R, CHIP_H);

  ctx.font = font;
  const ancho = (t: string) => ctx.measureText(t).width;
  // el nombre entero: si no cabe en una línea, sigue en otra (sin "…")
  const lineas = lineasDeNombre(ancho, item.name);
  const tw = Math.max(...lineas.map(ancho));
  const w = Math.ceil(textoX + tw + PAD_R);
  const h = altoNombre(lineas.length);
  // con una línea, centrada; con varias, cada una en la suya
  const fila = lineas.length > 1 ? LINEA_H : h;
  const arriba = lineas.length > 1 ? PAD_V_NOMBRE : 0;
  lienzo(w, h, ctx);
  ctx.font = font;

  const paleta = resaltado ? RESALTADO : TEMAS[tema];
  // el resaltado lleva un borde blanco más grueso
  const borde = resaltado ? 2 : 1;
  roundRect(
    ctx,
    borde / 2,
    borde / 2,
    w - borde,
    h - borde,
    Math.min(h, CHIP_H) / 2
  );
  ctx.fillStyle = paleta.fondo;
  ctx.fill();
  ctx.strokeStyle = paleta.borde;
  ctx.lineWidth = borde;
  ctx.stroke();

  // el icono, siempre centrado en el alto del badge (tenga las líneas que tenga)
  if (!item.sinIcono) {
    const colorIco = resaltado ? RESALTADO.texto : colorIcono(item.color);
    const img = imagenDeIcono(item.icon);
    const y = (h - ICON) / 2;
    if (img) dibujarImagenIcono(ctx, img, colorIco, PAD_L, y, ICON);
    else dibujarIcono(ctx, item.icon, colorIco, PAD_L, y, ICON);
  }

  ctx.fillStyle = paleta.texto;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  lineas.forEach((linea, i) => {
    ctx.fillText(linea, textoX, arriba + i * fila + fila / 2 + 0.5);
  });

  const chip: Chip = {
    key,
    canvas: ctx.canvas,
    width: ctx.canvas.width,
    height: ctx.canvas.height,
    size: h,
  };
  chipCache.set(key, chip);
  return chip;
}

/** Cuántas geocercas y cuántos trayectos junta un cluster. */
export type ConteoCluster = { geocercas: number; trayectos: number };

export function contarCluster(miembros: ItemNombre[]): ConteoCluster {
  const trayectos = miembros.filter((m) => m.trayectoId).length;
  return { geocercas: miembros.length - trayectos, trayectos };
}

export const claveCluster = (c: ConteoCluster, tema: TemaChip) =>
  `cluster|${c.geocercas}|${c.trayectos}|${tema}`;

/** Cada tipo del cluster con su icono: "2 geocercas", "1 trayecto". */
export function partesCluster(
  c: ConteoCluster,
  textos: TextosLugares = textosLugares()
): { icono: string; texto: string }[] {
  const partes: { icono: string; texto: string }[] = [];
  if (c.geocercas > 0)
    partes.push({
      icono: "pin",
      texto: textos(
        c.geocercas === 1 ? "map.geofences_one" : "map.geofences_many",
        { n: c.geocercas }
      ),
    });
  if (c.trayectos > 0)
    partes.push({
      icono: "ruta",
      texto: textos(
        c.trayectos === 1 ? "catalog.routes_one" : "catalog.routes_many",
        { n: c.trayectos }
      ),
    });
  return partes;
}

/** Texto del cluster en una línea (pruebas, lectores): "2 geocercas · 1 trayecto". */
export const textoCluster = (
  c: ConteoCluster,
  textos: TextosLugares = textosLugares()
) =>
  partesCluster(c, textos)
    .map((p) => p.texto)
    .join(" · ");

/** Alto de cada fila del cluster cuando junta geocercas y trayectos. */
const FILA_CLUSTER = 18;
/** Margen arriba y abajo del cluster de varias filas. */
const PAD_V = 3;

/** Alto del cluster: el de un badge con una fila; si no, una por tipo. */
export function altoCluster(filas: number): number {
  return filas <= 1 ? CHIP_H : PAD_V * 2 + filas * FILA_CLUSTER;
}

/**
 * Cluster: lugares que se pisarían, como un badge con cuántos son de cada
 * tipo, en columna: una fila por tipo, cada una con su icono.
 */
export function chipCluster(
  c: ConteoCluster,
  tema: TemaChip = "noche",
  textos: TextosLugares = textosLugares()
): Chip {
  // el texto va en la clave: en otro idioma es otra imagen
  const key = `${claveCluster(c, tema)}|${textoCluster(c, textos)}`;
  const hit = chipCache.get(key);
  if (hit) return hit;

  const font = `500 12px ui-sans-serif, system-ui, sans-serif`;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx)
    return chipSinCanvas(key, PAD_R * 2, altoCluster(partesCluster(c).length));

  ctx.font = font;
  const partes = partesCluster(c, textos);
  const anchoTexto = Math.max(
    ...partes.map((p) => ctx.measureText(p.texto).width)
  );
  const w = Math.ceil(PAD_L + ICON + GAP + anchoTexto + PAD_R);
  const h = altoCluster(partes.length);
  // con una fila, el alto completo; con varias, cada fila centrada en la suya
  const fila = partes.length > 1 ? FILA_CLUSTER : h;
  const arriba = partes.length > 1 ? PAD_V : 0;
  lienzo(w, h, ctx);
  ctx.font = font;

  const paleta = TEMAS[tema];
  roundRect(ctx, 0.5, 0.5, w - 1, h - 1, Math.min(h, CHIP_H) / 2);
  ctx.fillStyle = paleta.fondo;
  ctx.fill();
  ctx.strokeStyle = paleta.borde;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  ctx.fillStyle = paleta.texto;
  partes.forEach((parte, i) => {
    const medio = arriba + i * fila + fila / 2;
    dibujarIcono(
      ctx,
      parte.icono,
      COLOR_ICONO_DEF,
      PAD_L,
      medio - ICON / 2,
      ICON
    );
    ctx.fillText(parte.texto, PAD_L + ICON + GAP, medio + 0.5);
  });

  const chip: Chip = {
    key,
    canvas: ctx.canvas,
    width: ctx.canvas.width,
    height: ctx.canvas.height,
    size: h,
  };
  chipCache.set(key, chip);
  return chip;
}

/** Un badge del mapa: un lugar, o un cluster de varios (geocercas, trayectos). */
export type BadgeMapa = { item: ItemNombre; miembros: ItemNombre[] };

const esCluster = (b: BadgeMapa) => b.miembros.length > 1;

function chipDe(b: BadgeMapa, tema: TemaChip, textos: TextosLugares): Chip {
  return esCluster(b)
    ? chipCluster(contarCluster(b.miembros), tema, textos)
    : chipEtiqueta(b.item, tema);
}

/** Ancho y alto del badge en pantalla (el ancho sale de la imagen). */
function medidaChip(item: ItemNombre, tema: TemaChip) {
  const chip = chipEtiqueta(item, tema);
  return {
    w: (chip.width / chip.height) * chip.size,
    h: chip.size,
    dy: dyBadge(item, chip.size),
  };
}

/** Padres antes que interiores; entre iguales, el lugar más grande. */
const prioridadChip = (item: ItemNombre) =>
  (item.inner ? 0 : 1e9) + (item.radio_m ?? 0);

/**
 * Badge de un padre sobre el ancla; interior, en ella; "abajo", debajo. Uno
 * más alto (nombre en varias líneas) crece hacia afuera: el borde cercano al
 * ancla queda donde el de una línea.
 */
function dyBadge(item: ItemNombre, alto = CHIP_H): number {
  const extra = (alto - CHIP_H) / 2;
  if (item.abajo) return 22 + extra;
  return item.inner ? 0 : -18 - extra;
}

function offsetBadge(b: BadgeMapa, tema: TemaChip): [number, number] {
  if (esCluster(b)) {
    // más alto en columna: crece hacia afuera, el borde cercano no se mueve
    const filas = partesCluster(contarCluster(b.miembros)).length;
    const extra = (altoCluster(filas) - CHIP_H) / 2;
    return [0, b.item.abajo ? 22 + extra : -18 - extra];
  }
  return [0, dyBadge(b.item, chipEtiqueta(b.item, tema).size)];
}

type EntradaAtlas = {
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  mask: false;
};
type Atlas = {
  canvas: HTMLCanvasElement;
  mapping: Record<string, EntradaAtlas>;
};

/** Últimos atlas dibujados: el mismo conjunto de badges no se redibuja. */
const atlasCache = new Map<string, Atlas>();
const MAX_ATLAS_CACHE = 12;

function dibujarAtlas(pagina: Pagina, chips: Map<string, Chip>): Atlas {
  const firma = Object.keys(pagina.posiciones)
    .sort((a, b) => a.localeCompare(b))
    .join("\u0000");
  const hit = atlasCache.get(firma);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = pagina.ancho;
  canvas.height = pagina.alto;
  const ctx = canvas.getContext("2d");
  const mapping: Record<string, EntradaAtlas> = {};
  for (const [key, p] of Object.entries(pagina.posiciones)) {
    const chip = chips.get(key);
    if (chip?.canvas) ctx?.drawImage(chip.canvas, p.x, p.y);
    mapping[key] = {
      ...p,
      anchorX: p.width / 2,
      anchorY: p.height / 2,
      mask: false,
    };
  }
  const atlas = { canvas, mapping };
  atlasCache.set(firma, atlas);
  if (atlasCache.size > MAX_ATLAS_CACHE) {
    const masViejo = atlasCache.keys().next().value;
    if (masViejo !== undefined) atlasCache.delete(masViejo);
  }
  return atlas;
}

/** Atlas con sus badges: cada página va en su propia capa. */
function paginasDeBadges(
  badges: BadgeMapa[],
  tema: TemaChip,
  textos: TextosLugares
) {
  const chips = new Map<string, Chip>();
  for (const b of badges) {
    const chip = chipDe(b, tema, textos);
    chips.set(chip.key, chip);
  }
  return empaquetarChips([...chips.values()]).map((pagina) => ({
    atlas: dibujarAtlas(pagina, chips),
    badges: badges.filter(
      (b) => chipDe(b, tema, textos).key in pagina.posiciones
    ),
  }));
}

/**
 * deck.gl sube a una textura cualquier imagen del navegador (también un
 * canvas) que reciba en `iconAtlas`, aunque su tipo solo declare
 * string | Texture. Pasar el canvas evita convertirlo a URL y cargarlo de
 * nuevo de forma asíncrona.
 */
const atlasDeck = (canvas: HTMLCanvasElement) =>
  canvas as unknown as IconLayerProps["iconAtlas"];

const PROPS_COMUNES = {
  pickable: true,
  billboard: true,
  sizeUnits: "pixels" as const,
  textureParameters: {
    minFilter: "linear" as const,
    magFilter: "linear" as const,
  },
  parameters: { depthCompare: "always" as const },
};

/**
 * Badges de nombres sueltos, con el mismo aspecto que los de Lugares pero sin
 * clusters ni resaltado: para unos pocos nombres fijos (p. ej. el origen y el
 * destino de un viaje).
 */
export function capasBadgesNombres(
  items: ItemNombre[],
  {
    layerId = "badges-nombres",
    mapStyle = "dark",
  }: { layerId?: string; mapStyle?: string } = {}
): LayersList {
  const tema = temaChipMapa(mapStyle);
  const textos = textosLugares();
  const badges: BadgeMapa[] = items.map((item) => ({ item, miembros: [item] }));
  return paginasDeBadges(badges, tema, textos).map(
    ({ atlas, badges: data }, i) =>
      new IconLayer<BadgeMapa>({
        ...PROPS_COMUNES,
        pickable: false,
        id: `${layerId}-${i}`,
        data,
        iconAtlas: atlasDeck(atlas.canvas),
        iconMapping: atlas.mapping,
        getIcon: (b) => chipEtiqueta(b.item, tema).key,
        getPosition: (b) => [b.item.ancla[1], b.item.ancla[0]],
        getSize: (b) => chipEtiqueta(b.item, tema).size,
        getPixelOffset: (b) => offsetBadge(b, tema),
        updateTriggers: {
          getIcon: [data, tema],
          getPosition: data,
          getSize: data,
          getPixelOffset: data,
        },
      })
  );
}

/** Sin lugar resaltado desde la lista. */
const SIN_RESALTADO: { id: string | null; t: number } = { id: null, t: 0 };

export type OpcionesNombres = {
  /** Cambia al reabrir Lugares (deck.gl vuelve a crear la capa). */
  layerId?: string;
  mapStyle?: string;
  zoom?: number;
  onNombre?: (item: ItemNombre) => void;
  /** Badge bajo el mouse (null al salir): el clic derecho abre su menú. */
  onHoverNombre?: (item: ItemNombre | null) => void;
  /**
   * Lugar con hover en la lista y avance de su animación (0 → 1): el badge
   * resaltado aparece encima del normal, creciendo y con fundido.
   */
  resaltadoAnim?: { id: string | null; t: number };
  /** Badge (o cluster) bajo el mouse y dónde, para su tooltip; null al salir. */
  onHoverBadge?: (
    badge: BadgeMapa | null,
    pos: { x: number; y: number }
  ) => void;
  /** Los textos de los clusters ("2 geocercas"), en el idioma de la página. */
  textos?: TextosLugares;
  /**
   * Clic en un cluster: acercar solo lo justo para que se abra (no ir a una
   * de sus geocercas). Recibe el centro de sus miembros y ese zoom.
   */
  onAcercar?: (centro: LatLon, zoom: number) => void;
};

/**
 * Badges de nombres (icono dentro). Los que quedarían juntos se muestran en
 * un cluster "N geocercas"; más una capa para el resaltado.
 */
export function capasNombresGeocercas(
  items: ItemNombre[],
  {
    layerId = "place-names",
    mapStyle = "dark",
    zoom = 22,
    onNombre,
    onHoverNombre,
    resaltadoAnim = SIN_RESALTADO,
    onHoverBadge,
    onAcercar,
    textos = textosLugares(),
  }: OpcionesNombres = {}
): LayersList {
  const tema = temaChipMapa(mapStyle);
  const separar = (miembros: ItemNombre[]) =>
    onAcercar?.(
      centroDeAnclas(miembros),
      zoomParaSeparar(miembros, zoom, (d) => medidaChip(d, tema), prioridadChip)
    );
  // los que se pisarían, juntos en un cluster que dice cuántos son; las
  // interiores, solo con las de su padre y cuando el padre ya se abrió
  const badges: BadgeMapa[] = agruparConInteriores(
    items,
    zoom,
    (d) => medidaChip(d, tema),
    prioridadChip
  ).map((miembros) => ({ item: miembros[0]!, miembros }));

  const capas: LayersList = paginasDeBadges(badges, tema, textos).map(
    ({ atlas, badges: data }, i) =>
      new IconLayer<BadgeMapa>({
        ...PROPS_COMUNES,
        id: `${layerId}-${i}`,
        data,
        iconAtlas: atlasDeck(atlas.canvas),
        iconMapping: atlas.mapping,
        getIcon: (b) => chipDe(b, tema, textos).key,
        getPosition: (b) => [b.item.ancla[1], b.item.ancla[0]],
        getSize: (b) => chipDe(b, tema, textos).size,
        getPixelOffset: (b) => offsetBadge(b, tema),
        // clic en un cluster: se acerca hasta que se abre; en un lugar, va a él
        onClick: ({ object }) => {
          if (!object) return;
          if (esCluster(object) && onAcercar) separar(object.miembros);
          else onNombre?.(object.item);
        },
        // un cluster no abre el menú de un lugar: no se sabe cuál
        onHover: ({ object, x, y }) => {
          onHoverNombre?.(object && !esCluster(object) ? object.item : null);
          onHoverBadge?.(object ?? null, { x, y });
        },
        updateTriggers: {
          getIcon: [data, tema, textos],
          getPosition: data,
          getSize: data,
          getPixelOffset: data,
        },
      })
  );

  // el resaltado, encima de todo (aunque su nombre esté en un cluster)
  const { id: resaltadoId, t } = resaltadoAnim;
  const resaltado =
    resaltadoId && t > 0 ? items.find((i) => i.id === resaltadoId) : undefined;
  if (resaltado) {
    const chip = chipEtiqueta(resaltado, tema, true);
    const [pagina] = empaquetarChips([chip]);
    const atlas = pagina
      ? dibujarAtlas(pagina, new Map([[chip.key, chip]]))
      : null;
    if (atlas) {
      capas.push(
        new IconLayer<ItemNombre>({
          ...PROPS_COMUNES,
          id: `${layerId}-resaltado`,
          data: [resaltado],
          iconAtlas: atlasDeck(atlas.canvas),
          iconMapping: atlas.mapping,
          getIcon: () => chip.key,
          getPosition: (d) => [d.ancla[1], d.ancla[0]],
          // crece desde el tamaño normal mientras se funde
          getSize: () => chip.size * (1 + (ESCALA_RESALTADO - 1) * t),
          opacity: t,
          getPixelOffset: (d) => [0, dyBadge(d, chip.size)],
          onClick: ({ object }) => {
            if (object) onNombre?.(object);
          },
          onHover: ({ object, x, y }) => {
            onHoverNombre?.(object ?? null);
            onHoverBadge?.(
              object ? { item: object, miembros: [object] } : null,
              {
                x,
                y,
              }
            );
          },
          updateTriggers: { getIcon: [resaltado, tema], getSize: t },
        })
      );
    }
  }
  return capas;
}
