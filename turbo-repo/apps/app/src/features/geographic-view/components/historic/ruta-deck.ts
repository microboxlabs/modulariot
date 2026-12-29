"use client";

// El recorrido de Histórico en deck.gl, con el mismo aspecto que tenía como
// capas de Mapbox (y que los trayectos de Lugares): la línea azul con sus
// flechas de sentido (en gris donde los pulsos llegaron tarde), y los tramos
// sin señal punteados. Su duración ya no va en un aviso aparte: la muestra el
// marcador del síntoma de sin señal. En deck.gl son capas como el camión y los síntomas: se ordenan y
// apagan desde la tarjeta de capas.
import { IconLayer, Layer, PathLayer } from "deck.gl";
import { dibujarFlecha } from "@/features/places/routes/route-arrows";
import type { Hueco } from "./historic-playback";
import { COLOR_NIVEL } from "./historic-chart";

type LonLat = [number, number];
type RGBA = [number, number, number, number];

/** "tray-line" de Lugares: #1C64F2 al 80 %, 2.5 px. */
const AZUL_RUTA: RGBA = [28, 100, 242, 204];
/** El borde oscuro bajo el punteado: #111827 al 55 %, 5 px. */
const BORDE_HUECO: RGBA = [17, 24, 39, 140];
const BLANCO: RGBA = [255, 255, 255, 255];
/** Donde los pulsos llegaron tarde: gray-400 (#9CA3AF), igual de opaco. */
const GRIS_TARDE: RGBA = [156, 163, 175, 217];

/** Un pedazo de la línea con un solo estado: a tiempo o llegado tarde. */
export type Corrida = {
  camino: LonLat[];
  tarde: boolean;
  /** el nivel de la condición abierta en ese pedazo (sin caso: undefined) */
  nivel?: number;
};

/** "#RRGGBB" a RGBA, con su opacidad. */
function rgba(hex: string, alfa: number): RGBA {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alfa];
}

/**
 * El color de un pedazo: el de su condición si hay un caso abierto (como la
 * línea del gráfico); si no, azul, o gris donde llegó tarde.
 */
export function colorCorrida(d: Corrida, alfa = 204): RGBA {
  if (d.nivel !== undefined)
    return rgba(COLOR_NIVEL[d.nivel] ?? COLOR_NIVEL[0], alfa);
  const [r, g, b] = d.tarde ? GRIS_TARDE : AZUL_RUTA;
  return [r, g, b, alfa];
}

/**
 * Cada tramo partido en corridas a tiempo y tarde. Un segmento es tarde si
 * el pulso donde termina llegó tarde (ese pedazo del recorrido se supo
 * después). Las corridas vecinas comparten su punto de unión: la línea sigue
 * sin cortes.
 */
export function corridasPorDemora(
  tramos: LonLat[][],
  tardios: boolean[][],
  /** por cada punto: el nivel de la condición abierta (-1 sin caso) */
  niveles?: number[][]
): Corrida[] {
  const corridas: Corrida[] = [];
  tramos.forEach((tramo, k) => {
    const tarde = tardios[k] ?? [];
    const nivelDe = (i: number): number | undefined => {
      const n = niveles?.[k]?.[i];
      return n === undefined || n < 0 ? undefined : n;
    };
    let actual: Corrida | undefined;
    for (let i = 1; i < tramo.length; i++) {
      const esTarde = tarde[i] === true;
      const inicio = tramo[i - 1];
      const fin = tramo[i];
      if (!inicio || !fin) continue;
      const nivel = nivelDe(i);
      if (
        actual === undefined ||
        actual.tarde !== esTarde ||
        actual.nivel !== nivel
      ) {
        actual = { camino: [inicio], tarde: esTarde };
        if (nivel !== undefined) actual.nivel = nivel;
        corridas.push(actual);
      }
      actual.camino.push(fin);
    }
  });
  return corridas;
}

/** Como Mapbox: píxeles entre flecha y flecha a lo largo de la línea. */
export const ESPACIADO_FLECHAS_PX = 80;
const LADO_FLECHA = 14;
/** el mundo en píxeles a zoom 0 (teselas de 512, como Mapbox) */
const MUNDO_PX = 512;

/** Lon/lat a píxeles del mundo (Web Mercator) al zoom dado. */
function aPixeles([lon, lat]: LonLat, zoom: number): [number, number] {
  const escala = MUNDO_PX * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [
    ((lon + 180) / 360) * escala,
    (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * escala,
  ];
}

export type Flecha = { posicion: LonLat; angulo: number };

/**
 * Las flechas a lo largo de cada tramo, cada `espaciado` píxeles de pantalla
 * al zoom dado (la primera a medio espacio del inicio, como Mapbox), giradas
 * con la línea: el ángulo es en grados, antihorario desde el este.
 *
 * El ángulo sale de la cuerda de medio espacio antes a medio espacio después
 * (no del segmento donde cae): con pulsos que van y vienen unos metros (dos
 * fuentes, ruido del GPS) cada segmento apunta a cualquier lado. Y una flecha
 * a menos de medio espacio en línea recta de la anterior no va: en un
 * zigzag el largo del camino crece, pero en pantalla quedarían encimadas.
 */
export function flechasEnRuta(
  tramos: LonLat[][],
  zoom: number,
  espaciado = ESPACIADO_FLECHAS_PX
): Flecha[] {
  const flechas: Flecha[] = [];
  for (const tramo of tramos) {
    const px = tramo.map((p) => aPixeles(p, zoom));
    // largo acumulado (px) hasta cada punto
    const acum = [0];
    for (let i = 1; i < px.length; i++)
      acum.push(
        acum[i - 1] +
          Math.hypot(px[i][0] - px[i - 1][0], px[i][1] - px[i - 1][1])
      );
    const total = acum.at(-1) ?? 0;
    if (total === 0) continue;
    // el punto (lon/lat y px) a una distancia del inicio, por el camino
    let k = 1;
    const en = (d: number, desdeInicio = false) => {
      if (desdeInicio) k = 1;
      while (k < acum.length - 1 && acum[k] < d) k++;
      const a = k - 1;
      const largo = acum[k] - acum[a];
      const f = largo === 0 ? 0 : (d - acum[a]) / largo;
      return {
        lonlat: [
          tramo[a][0] + (tramo[k][0] - tramo[a][0]) * f,
          tramo[a][1] + (tramo[k][1] - tramo[a][1]) * f,
        ] as LonLat,
        px: [
          px[a][0] + (px[k][0] - px[a][0]) * f,
          px[a][1] + (px[k][1] - px[a][1]) * f,
        ],
      };
    };
    let previa: number[] | null = null;
    for (let d = espaciado / 2; d <= total; d += espaciado) {
      const atras = en(Math.max(0, d - espaciado / 2), true).px;
      const adelante = en(Math.min(total, d + espaciado / 2), true).px;
      const aqui = en(d, true);
      const dx = adelante[0] - atras[0];
      const dy = adelante[1] - atras[1];
      if (dx === 0 && dy === 0) continue;
      if (
        previa &&
        Math.hypot(aqui.px[0] - previa[0], aqui.px[1] - previa[1]) <
          espaciado / 2
      )
        continue;
      previa = aqui.px;
      flechas.push({
        posicion: aqui.lonlat,
        // y de píxeles crece hacia el sur: se invierte para el ángulo
        angulo: (Math.atan2(-dy, dx) * 180) / Math.PI,
      });
    }
  }
  return flechas;
}

/**
 * Los trazos de un punteado sobre una recta, al zoom dado: `lleno` píxeles
 * de trazo y `vacio` de espacio (como line-dasharray de Mapbox, que cuenta
 * en anchos de línea). Sin extensiones de deck.gl: cada trazo es un camino.
 */
export function punteado(
  desde: LonLat,
  hasta: LonLat,
  zoom: number,
  lleno: number,
  vacio: number
): LonLat[][] {
  const [ax, ay] = aPixeles(desde, zoom);
  const [bx, by] = aPixeles(hasta, zoom);
  const largo = Math.hypot(bx - ax, by - ay);
  if (largo === 0) return [];
  const en = (px: number): LonLat => {
    const f = Math.min(px / largo, 1);
    return [
      desde[0] + (hasta[0] - desde[0]) * f,
      desde[1] + (hasta[1] - desde[1]) * f,
    ];
  };
  const trazos: LonLat[][] = [];
  // tope: un hueco enorme a mucho zoom no genera millones de trazos
  const paso = Math.max(lleno + vacio, largo / 2000);
  for (let px = 0; px < largo; px += paso)
    trazos.push([en(px), en(px + lleno)]);
  return trazos;
}

let urlFlecha: string | null | undefined;
/** El mismo chevrón de los trayectos de Lugares, como imagen. */
function flechaUrl(): string | null {
  if (urlFlecha !== undefined) return urlFlecha;
  urlFlecha = null;
  try {
    const datos = dibujarFlecha();
    if (!datos) return null;
    const lienzo = document.createElement("canvas");
    lienzo.width = datos.width;
    lienzo.height = datos.height;
    lienzo.getContext("2d")?.putImageData(datos, 0, 0);
    urlFlecha = lienzo.toDataURL("image/png");
  } catch {
    // sin canvas (tests): sin flechas
  }
  return urlFlecha;
}

/** La línea (azul; gris donde llegó tarde) y sus flechas. */
export function capasRuta(
  corridas: Corrida[],
  flechas: Flecha[],
  /** un viaje bajo el cursor: el resto de la línea se atenúa y él va encima */
  viaje?: Corrida[] | null
): Layer[] {
  const url = flechaUrl();
  const capas: Layer[] = [
    new PathLayer({
      id: "historic-route-line",
      data: corridas,
      getPath: (d: Corrida) => d.camino,
      getColor: (d: Corrida) => colorCorrida(d, viaje ? 25 : 204),
      updateTriggers: { getColor: Boolean(viaje) },
      getWidth: 2.5,
      widthUnits: "pixels",
      capRounded: true,
      jointRounded: true,
      parameters: { depthTest: false },
    }) as Layer,
  ];
  if (url)
    capas.push(
      new IconLayer({
        id: "historic-route-flechas",
        data: flechas,
        getPosition: (d: Flecha) => d.posicion,
        getAngle: (d: Flecha) => d.angulo,
        getIcon: () => ({
          url,
          width: LADO_FLECHA * 2,
          height: LADO_FLECHA * 2,
          mask: false,
        }),
        getSize: LADO_FLECHA,
        // en el plano del mapa, como "icon-rotation-alignment: map"
        billboard: false,
        parameters: { depthTest: false },
      }) as Layer
    );
  if (viaje)
    capas.splice(
      1,
      0,
      new PathLayer({
        id: "historic-route-viaje",
        data: viaje,
        getPath: (d: Corrida) => d.camino,
        getColor: (d: Corrida) => colorCorrida(d, 235),
        getWidth: 4,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
        parameters: { depthTest: false },
      }) as Layer
    );
  return capas;
}

/** Los tramos sin señal: borde oscuro bajo un punteado blanco. */
export function capasSinSenal(huecos: Hueco[], zoom: number): Layer[] {
  const ruta = (h: Hueco): LonLat[] => [h.desde, h.hasta];
  return [
    new PathLayer({
      id: "historic-gaps-casing",
      data: huecos,
      getPath: ruta,
      getColor: BORDE_HUECO,
      getWidth: 5,
      widthUnits: "pixels",
      parameters: { depthTest: false },
    }) as Layer,
    // line-dasharray [2, 1.5] en anchos de 2.5 px: 5 px de trazo, 3.75 de
    // espacio (por nivel de zoom entero)
    new PathLayer({
      id: "historic-gaps-line",
      data: huecos.flatMap((h) =>
        punteado(h.desde, h.hasta, zoom, 2 * 2.5, 1.5 * 2.5)
      ),
      getPath: (d: LonLat[]) => d,
      getColor: BLANCO,
      getWidth: 2.5,
      widthUnits: "pixels",
      parameters: { depthTest: false },
    }) as Layer,
  ];
}
