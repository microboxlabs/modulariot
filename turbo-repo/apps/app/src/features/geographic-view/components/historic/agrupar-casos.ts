// Los síntomas del recorrido que quedan juntos en pantalla se agrupan en un
// círculo con su cantidad (como los vehículos en vivo). El grupo toma el
// nivel más alto de sus miembros, y la lista va de menor a mayor nivel para
// que, al dibujar, el peor quede encima.
import Supercluster from "supercluster";

type Agrupable = {
  id: string;
  longitude: number;
  latitude: number;
  nivel: number;
};

export type Agrupado<P extends Agrupable> = P & {
  /** 1 si es un caso suelto */
  cantidad: number;
  /** los casos del grupo (el mismo caso, si es suelto) */
  miembros: P[];
};

const RADIO_PX = 40;
// el agrupado es por distancia en pantalla (RADIO_PX) en todos los zoom del
// mapa (hasta 22). Con un tope más bajo, al acercar más allá los casos del
// mismo punto dejaban de ser grupo y quedaban apilados: se veía uno y el
// resto "desaparecía"
const ZOOM_MAX = 24;

export function agruparCasos<P extends Agrupable>(
  puntos: P[],
  zoom: number
): Agrupado<P>[] {
  const indice = new Supercluster<{ i: number }>({
    radius: RADIO_PX,
    maxZoom: ZOOM_MAX,
    minPoints: 2,
    extent: 512,
  });
  indice.load(
    puntos.map((p, i) => ({
      type: "Feature" as const,
      properties: { i },
      geometry: {
        type: "Point" as const,
        coordinates: [p.longitude, p.latitude],
      },
    }))
  );
  const grupos = indice
    .getClusters([-180, -85, 180, 85], Math.max(0, Math.floor(zoom)))
    .map((f): Agrupado<P> => {
      const props = f.properties as {
        cluster?: boolean;
        cluster_id?: number;
        i?: number;
      };
      if (!props.cluster) {
        const p = puntos[props.i as number];
        return { ...p, cantidad: 1, miembros: [p] };
      }
      const miembros = indice
        .getLeaves(props.cluster_id as number, Infinity)
        .map((l) => puntos[l.properties.i]);
      const peor = miembros.reduce((a, b) => (b.nivel > a.nivel ? b : a));
      const [longitude, latitude] = f.geometry.coordinates;
      return {
        ...peor,
        id: `grupo-${props.cluster_id}`,
        longitude,
        latitude,
        cantidad: miembros.length,
        miembros,
      };
    });
  // el peor al final: se dibuja encima
  return grupos.sort((a, b) => a.nivel - b.nivel);
}
