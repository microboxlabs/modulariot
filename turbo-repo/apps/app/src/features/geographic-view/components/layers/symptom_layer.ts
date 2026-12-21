import { CompositeLayer, IconLayer, Layer } from "deck.gl";
import { CENTRO } from "../historic/compose-icono";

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
  /** el caso de origen, para el hover */
  origen: T;
};

/** Un punto con su imagen ya compuesta (círculo + síntoma + condición). */
export type SintomaConImagen<T = unknown> = SintomaPunto<T> & {
  imagen: string;
};

/** El alto de la imagen en pantalla (su círculo mide ~80 % de esto). */
const TAMANO = 56;
const LADO_IMAGEN = 128;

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
    return [
      new IconLayer({
        id: `${this.props.id}-marcador`,
        data,
        getPosition: (d: SintomaConImagen) => [d.longitude, d.latitude],
        getIcon: (d: SintomaConImagen) => ({
          url: d.imagen,
          width: LADO_IMAGEN,
          height: LADO_IMAGEN,
          // el punto del caso es el centro del círculo, no de la imagen
          anchorX: CENTRO.x,
          anchorY: CENTRO.y,
          mask: false,
        }),
        getSize: TAMANO,
        pickable,
        onHover,
        parameters: { depthTest: false },
      }) as Layer,
    ];
  }
}
