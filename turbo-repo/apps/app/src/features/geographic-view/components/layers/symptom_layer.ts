import { CompositeLayer, IconLayer, Layer } from "deck.gl";
import { ALTO, CENTRO, type ImagenMarcador } from "../historic/compose-icono";

/** Un síntoma (o un grupo) del recorrido, listo para dibujar. */
export type SintomaPunto<T = unknown> = {
  id: string;
  longitude: number;
  latitude: number;
  /** nivel de su condición (0 estable … 4 código negro) */
  nivel: number;
  /** el ícono del síntoma (imagen) y su tamaño original */
  icono: { url: string; width: number; height: number };
  /** el ícono de su condición (imagen), para la esquina */
  condicion: { url: string; width: number; height: number } | null;
  /** cuántos casos junta (1: uno solo; más: un grupo) */
  cantidad: number;
  /** texto junto al círculo (la duración de un sin señal); sin él, nada */
  etiqueta?: string | null;
  /** el caso de origen, para el hover */
  origen: T;
};

/** Un punto con su imagen ya compuesta (círculo + síntoma + condición). */
export type SintomaConImagen<T = unknown> = SintomaPunto<T> & {
  imagen: ImagenMarcador;
};

/** El alto de la imagen en pantalla (su círculo mide ~80 % de esto). */
// el círculo se ve como antes (34 px por cada 128 de imagen)
const TAMANO = Math.round((34 * ALTO) / 128);

/**
 * Los síntomas del recorrido como los pines de los vehículos, pero cada uno
 * es una sola imagen: se dibuja entero antes que el siguiente, así los que
 * quedan cerca se superponen de a uno (el peor, encima) y no "pegados". Es
 * una capa más en deck.gl: ordenable y apagable.
 */
export class SymptomLayer extends CompositeLayer<any> {
  static readonly layerName = "SymptomLayer";

  renderLayers(): Layer[] {
    const data: SintomaConImagen[] = this.props.data ?? [];
    const { onHover, pickable } = this.props;
    // un caso enfocado (bajo el mouse), o los de un lapso enfocado: los
    // demás, casi transparentes (una lista vacía los atenúa a todos)
    const enfocado: string | readonly string[] | null =
      this.props.enfocado ?? null;
    const visible = (id: string) =>
      enfocado === null ||
      (typeof enfocado === "string" ? id === enfocado : enfocado.includes(id));
    return [
      new IconLayer({
        id: `${this.props.id}-marcador`,
        data,
        getPosition: (d: SintomaConImagen) => [d.longitude, d.latitude],
        getIcon: (d: SintomaConImagen) => ({
          url: d.imagen.url,
          // más ancha con la píldora de la duración: el alto manda el tamaño
          width: d.imagen.width,
          height: d.imagen.height,
          // el punto del caso es el centro del círculo, no de la imagen
          anchorX: CENTRO.x,
          anchorY: CENTRO.y,
          mask: false,
        }),
        getSize: TAMANO,
        getColor: (d: SintomaConImagen) =>
          visible(d.id) ? [255, 255, 255, 255] : [255, 255, 255, 45],
        updateTriggers: { getColor: enfocado },
        pickable,
        onHover,
        parameters: { depthTest: false },
      }) as Layer,
    ];
  }
}
