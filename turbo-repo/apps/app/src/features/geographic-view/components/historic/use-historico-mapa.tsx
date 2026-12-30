"use client";

// Histórico sobre un mapa: los pulsos de una patente en un rango, dibujados
// como recorrido (línea por condición y demora, flechas, huecos), el camión
// reproducido, los síntomas y, al pie, la línea de tiempo con sus controles.
// Lo usan la vista geográfica y el mapa de viaje (síntomas y bento).
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Layer } from "@deck.gl/core";
import { ScatterplotLayer } from "deck.gl";
import type { MapRef } from "react-map-gl";
import { TbStack2 } from "react-icons/tb";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useHistoricPulse } from "@/features/signal-history/hooks/use-historic-pulse";
import { handleDownloadCsv } from "@/features/signal-history/utils/download-csv";
import { flyTo } from "@/features/map-visualization/map-view-utils";
import { PinLayer as PinCamion } from "../layers/pin_layer";
import { SymptomLayer } from "../layers/symptom_layer";
import HistoricTimeline, {
  HistoricTimelineSkeleton,
} from "./historic-timeline";
import type { CargaHistorico } from "./historic-load-pill";
import { COLOR_NIVEL } from "./historic-chart";
import type { Viaje } from "./viajes-del-rango";
import HistoricPlayControls from "./historic-play-controls";
import {
  puntosDeCasos,
  retrasoEnCaso,
  TarjetaCaso,
  TarjetaGrupo,
} from "./historic-symptom-markers";
import HistoricLayersCard from "./historic-layers-card";
import {
  enOrdenDeDibujo,
  useCapasHistorico,
  usePanelCapas,
} from "./capas-historico";
import { agruparCasos } from "./agrupar-casos";
import {
  claveImagen,
  marcadorOscuro,
  useImagenesSintomas,
} from "./compose-icono";
import { useIconosSintomas } from "./historic-sintomas";
import TarjetaFijada from "./tarjeta-fijada";
import MapTooltip from "../map-tooltip";
import PulseTooltip from "../tooltips/pulse-tooltip";
import PinTooltip from "../tooltips/pin-tooltip";
import type { MapPositionProperties } from "../../types/map";
import { useUmbralSinSenal } from "./use-umbral-sin-senal";
import { useCasosDelRango, type CasoDelRango } from "./use-casos-del-rango";
import {
  capasRuta,
  capasSinSenal,
  corridasPorDemora,
  flechasEnRuta,
} from "./ruta-deck";
import {
  duracionHueco,
  partirEnHuecos,
  posicionEn,
  pulsoAnterior,
  useReproduccion,
  type PuntoVehiculo,
} from "./historic-playback";

export type HistoricoMapa = {
  /** con `conVivo`: el cabezal está en el último pulso (lo en vivo) */
  enVivo: boolean;
  /** los pulsos pedidos (cargando, error, cuántos) */
  recorrido: Pick<
    ReturnType<typeof useHistoricPulse>,
    "positions" | "isLoading" | "error"
  >;
  /** cómo va lo que se pidió (pulsos y síntomas) y cómo volver a pedirlo */
  carga: CargaHistorico;
  /** lo que se recorre en la línea de tiempo (ms): la ventana del navegador */
  ventana: { desde: number; hasta: number };
  /** las capas del recorrido, el camión y los síntomas, en orden de dibujo */
  capas: Layer[];
  /** las tarjetas de los síntomas (hover y fijada), sobre el mapa */
  tarjetas: ReactNode;
  /** play, velocidad, seguir, viaje y CSV: flotan al pie del mapa */
  controles: ReactNode;
  /** la línea de tiempo y el panel de capas, bajo el mapa */
  barraInferior: ReactNode;
  /** un clic en el mapa (no en un marcador): cierra la tarjeta fijada */
  alClicMapa: () => void;
};

export function useHistoricoMapa({
  activo,
  placa,
  desde,
  hasta,
  mapRef,
  zoom,
  mapStyle,
  dict,
  umbralActivo = activo,
  conViajes = true,
  focoExterno = null,
  lapsoFijado = null,
  senales = null,
  verPulsos = false,
  onVerPulsos,
  ventanaExterna = null,
  conVivo = false,
  senalEnVivo = null,
  tarjetaVehiculo = null,
}: Readonly<{
  /** con patente y rango: pedir y dibujar */
  activo: boolean;
  placa: string;
  /** el rango (ISO) */
  desde: string;
  hasta: string;
  mapRef: RefObject<MapRef | null>;
  zoom: number;
  mapStyle: string;
  dict: I18nRecord;
  /** pedir el umbral de "sin señal" (antes de tener patente y rango) */
  umbralActivo?: boolean;
  /**
   * Los viajes: la franja del gráfico, su foco en el mapa y "Solo el viaje
   * actual". Sin ellos (el mapa de un viaje) se ve el recorrido entero.
   */
  conViajes?: boolean;
  /**
   * Un caso enfocado desde afuera (la línea de tiempo de la página bajo el
   * mouse): su tramo y dónde terminó, como al pasar por su marcador.
   */
  focoExterno?: CasoDelRango | null;
  /** un lapso fijado afuera (el paso con un clic): se encuadra y atenúa lo
   * demás, como el foco, pero el camión sigue al cabezal */
  lapsoFijado?: CasoDelRango | null;
  /**
   * Las señales ya cargadas por la página (el mapa de un viaje: las del
   * viaje): se dibujan esas y no se pide el histórico de la patente.
   */
  senales?: HistoricoMapa["recorrido"] | null;
  /** el viaje como pulsos (los dibuja quien llama): sin la línea ni sus
   * huecos; con `onVerPulsos`, los controles traen el selector */
  verPulsos?: boolean;
  onVerPulsos?: (pulsos: boolean) => void;
  /** un lapso elegido afuera (el paso fijado): la línea de tiempo se
   * acerca a él y solo se recorre ese lapso; null, todo el rango */
  ventanaExterna?: { desde: number; hasta: number } | null;
  /**
   * sobre datos en vivo (el bento): con el cabezal en el último pulso se
   * está "en vivo" (el camión está donde está el vehículo ahora); al llegar
   * pulsos nuevos, el cabezal los sigue
   */
  conVivo?: boolean;
  /**
   * la señal del vehículo según el detector: true llega, false se perdió;
   * null sin saber (se usa la antigüedad del último pulso)
   */
  senalEnVivo?: boolean | null;
  /**
   * el clic en el camión abre la tarjeta del vehículo de la vista general
   * (patente, descripción, viaje, condición y síntomas, velocidad) en el
   * instante del cabezal, con estos datos del vehículo que no cambian con
   * el recorrido (p. ej. el proveedor GPS); sin esto, la del pulso
   */
  tarjetaVehiculo?: { gps_provider?: string | null } | null;
}>): HistoricoMapa {
  const siguiendo = activo;
  const historico = { placa, desde, hasta };
  const pedido = useHistoricPulse(
    siguiendo && !senales ? placa.trim() : "",
    siguiendo && !senales ? desde : "",
    siguiendo && !senales ? hasta : ""
  );
  const recorrido = senales ?? pedido;
  // pidiendo el recorrido: lo que trabaja sobre él entero (reproducir, la
  // línea de tiempo, el CSV) espera. Con señales de la página no se bloquea
  const cargando = siguiendo && !senales && pedido.isLoading;
  // capas que se apagan y ordenan para ver cuál pesa
  const capasHist = useCapasHistorico();
  const [verPanelCapas, setVerPanelCapas] = usePanelCapas();
  // los pulsos del rango (con coordenadas) y, de ellos, el recorrido
  const pulsos = useMemo(
    () =>
      siguiendo
        ? recorrido.positions
            .filter(
              (p) =>
                Number.isFinite(p.longitude) &&
                Number.isFinite(p.latitude) &&
                Number.isFinite(Date.parse(p.timestamp))
            )
            .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
        : [],
    [siguiendo, recorrido.positions]
  );
  const ruta = useMemo(
    () => pulsos.map((p) => [p.longitude, p.latitude] as [number, number]),
    [pulsos]
  );
  // desde cuánto silencio es "sin señal": el síntoma de la organización
  const umbralSinSenal = useUmbralSinSenal(umbralActivo);
  const tiempos = useMemo(
    () => pulsos.map((p) => Date.parse(p.timestamp)),
    [pulsos]
  );
  // la ventana del selector de rango (null: todo el rango); otra consulta,
  // de nuevo todo
  const [ventana, setVentana] = useState<{
    desde: number;
    hasta: number;
  } | null>(null);
  useEffect(() => {
    setVentana(null);
  }, [historico.placa, historico.desde, historico.hasta]);
  const primerPulso = tiempos[0] ?? 0;
  const ultimoPulso = tiempos.at(-1) ?? 0;
  // se reproduce la ventana, recortada a donde hay pulsos
  const repDesde = Math.max(primerPulso, ventana?.desde ?? primerPulso);
  const repHasta = Math.max(
    repDesde,
    Math.min(ultimoPulso, ventana?.hasta ?? ultimoPulso)
  );
  const reproduccion = useReproduccion(repDesde, repHasta);
  // el síntoma bajo el mouse en el mapa: se marca cuándo fue en el gráfico
  const [casoResaltado, setCasoResaltado] = useState<CasoDelRango | null>(null);
  // seguir al camión: apagado de entrada; prendido, la cámara va con él
  const [seguirCamion, setSeguirCamion] = useState(false);
  // arrastrar el mapa lo suspende hasta el próximo play
  const [seguirSuspendido, setSeguirSuspendido] = useState(false);
  const { setT: moverCabezal, pausar } = reproduccion;
  const reproduccionRef = useRef(reproduccion.reproduciendo);
  reproduccionRef.current = reproduccion.reproduciendo;
  // al terminar de cargar: pausado, en el último pulso. Con datos en vivo,
  // un pulso nuevo mueve el cabezal solo si estaba en vivo: reproduciendo o
  // mirando el pasado, queda donde está
  const ultimoVisto = useRef<number | null>(null);
  const tActual = useRef(reproduccion.t);
  tActual.current = reproduccion.t;
  useEffect(() => {
    if (recorrido.isLoading) return;
    const antes = ultimoVisto.current;
    ultimoVisto.current = ultimoPulso;
    if (conVivo && antes !== null && tActual.current < antes) return;
    if (conVivo && antes !== null && reproduccionRef.current) return;
    pausar();
    moverCabezal(ultimoPulso);
  }, [recorrido.isLoading, ultimoPulso, moverCabezal, pausar, conVivo]);
  // el camión en el instante del cabezal, entre pulsos si hace falta
  const punto = useMemo(
    () => posicionEn(pulsos, tiempos, reproduccion.t, umbralSinSenal),
    [pulsos, tiempos, reproduccion.t, umbralSinSenal]
  );
  // con el cursor sobre el gráfico, el camión se ve donde estaba en ese
  // instante (la cámara sigue al cabezal, no al cursor)
  const [cursorGrafico, setCursorGrafico] = useState<number | null>(null);
  // un caso enfocado desde afuera (la línea de tiempo de la página) lleva
  // el camión a donde empezó, como el cursor del gráfico
  // reproduciendo, el camión va con el cabezal aunque haya un foco
  const focoEnTiempo = reproduccion.reproduciendo ? null : focoExterno;
  const tVisto = cursorGrafico ?? focoEnTiempo?.desde ?? null;
  // en vivo: pausado, en el último pulso y sin mirar otro instante
  // hay datos en vivo si el detector dice que la señal llega (un vehículo
  // detenido que manda pocos pulsos sigue en vivo); sin saberlo, si el
  // último pulso es reciente. Un viaje terminado no tiene "en vivo"
  const hayVivo =
    conVivo &&
    pulsos.length > 0 &&
    (senalEnVivo ?? Date.now() - ultimoPulso <= umbralSinSenal);
  const enVivo =
    hayVivo &&
    !reproduccion.reproduciendo &&
    tVisto === null &&
    pulsos.length > 0 &&
    reproduccion.t >= ultimoPulso;
  const irAVivo = useCallback(() => {
    pausar();
    setVentana(null);
    moverCabezal(ultimoPulso);
  }, [pausar, moverCabezal, ultimoPulso]);
  const puntoVisto = useMemo(
    () =>
      tVisto === null
        ? punto
        : posicionEn(pulsos, tiempos, tVisto, umbralSinSenal),
    [tVisto, punto, pulsos, tiempos, umbralSinSenal]
  );
  // el trayecto que se dibuja: solo el de la ventana
  // los huecos de todo el rango (el gráfico los muestra fuera de la ventana)
  const huecosDelRango = useMemo(
    () => partirEnHuecos(pulsos, tiempos, umbralSinSenal).huecos,
    [pulsos, tiempos, umbralSinSenal]
  );
  // los síntomas del vehículo en el rango, para el gráfico
  const { casos, ...cargaSintomas } = useCasosDelRango(
    siguiendo ? historico.placa.trim() : "",
    historico.desde,
    historico.hasta
  );
  // los síntomas que se ven: los de la ventana del gráfico
  const casosVisibles = useMemo(
    () =>
      ventana
        ? casos.filter(
            (c) => c.hasta >= ventana.desde && c.desde <= ventana.hasta
          )
        : casos,
    [casos, ventana]
  );
  // el viaje bajo el cursor del gráfico: el resto del recorrido se atenúa
  const [viajeActivo, setViajeActivo] = useState<Viaje | null>(null);
  // prendido de entrada: el viaje del cabezal queda enfocado (no solo al
  // pasar el cursor por el gráfico)
  const [soloViaje, setSoloViaje] = useState(true);
  // partido donde no hubo señal: los huecos no se unen con línea recta
  const { tramos, tardios, instantes, huecos } = useMemo(() => {
    const i = ventana ? Math.max(pulsoAnterior(tiempos, ventana.desde), 0) : 0;
    const j = ventana
      ? pulsoAnterior(tiempos, ventana.hasta)
      : pulsos.length - 1;
    return partirEnHuecos(
      pulsos.slice(i, j + 1),
      tiempos.slice(i, j + 1),
      umbralSinSenal
    );
  }, [pulsos, tiempos, ventana, umbralSinSenal]);

  // si la persona mueve el mapa mientras carga, al terminar no se encuadra
  const mapaMovido = useRef(false);
  useEffect(() => {
    if (!cargando) return;
    mapaMovido.current = false;
    const map = mapRef.current?.getMap();
    if (!map) return;
    const alMover = (e: { originalEvent?: unknown }) => {
      // solo los movimientos de la persona, no los del código
      if (e.originalEvent) mapaMovido.current = true;
    };
    map.on("movestart", alMover);
    return () => {
      map.off("movestart", alMover);
    };
  }, [cargando, placa, desde, hasta, mapRef]);
  // al terminar de cargar, encuadrar el recorrido
  useEffect(() => {
    if (mapaMovido.current) return;
    if (!siguiendo || recorrido.isLoading || !mapRef.current) return;
    if (ruta.length === 1) {
      flyTo(mapRef.current, ruta[0], 15);
    } else if (ruta.length > 1) {
      const lngs = ruta.map((c) => c[0]);
      const lats = ruta.map((c) => c[1]);
      mapRef.current.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 80, duration: 1000, maxZoom: 17 }
      );
    }
  }, [siguiendo, recorrido.isLoading, ruta]);
  // el nivel más alto de los síntomas abiertos en el instante del camión
  const tPunto = puntoVisto ? Date.parse(puntoVisto.timestamp) : Number.NaN;
  const nivelEnPunto = casos.reduce(
    (max, c) =>
      c.desde <= tPunto && tPunto < c.hasta ? Math.max(max, c.nivel) : max,
    0
  );
  const [tarjetaCamion, setTarjetaCamion] = useState<{
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    if (!siguiendo) setTarjetaCamion(null);
  }, [siguiendo]);
  const capasRecorrido = siguiendo
    ? [
        // la línea y sus flechas van en capasRuta (como un
        // trayecto de Lugares); aquí, el camión en el instante del cabezal
        new PinCamion({
          id: "historic-truck",
          data: puntoVisto ? [puntoVisto] : [],
          // un clic abre su tarjeta: el pulso en el instante del cabezal
          pickable: true,
          onClick: (info: { object?: unknown; x: number; y: number }) => {
            if (!info.object) return;
            clicEnMarcador.current = Date.now();
            setTarjetaCamion({ x: info.x, y: info.y });
          },
          // con un síntoma abierto en ese instante, el camión se ve como en
          // vivo con ese síntoma: la cara de su nivel y el ícono de condición
          faceCondition: Math.max(nivelEnPunto, 1),
          symptomCondition: nivelEnPunto,
          // en un hueco: gris, con cuánto lleva sin señal
          offline: puntoVisto?.sinSenal != null,
          label:
            puntoVisto?.sinSenal != null
              ? `${tr("geographic_view.historic.no_signal", dict)} · ${duracionHueco(puntoVisto.sinSenal)}`
              : null,
        }),
      ]
    : [];
  // los síntomas donde empezaron: el ícono del síntoma y, en su esquina, el
  // de su condición, dibujados en deck.gl como los vehículos
  const iconoDe = useIconosSintomas();
  const [casoBajoMouse, setCasoBajoMouse] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  // un clic en un marcador fija su tarjeta; en ella, la fila bajo el mouse
  // (previa) o la elegida con un clic (bloqueado) enfocan su caso en el mapa
  const [fijado, setFijado] = useState<{
    x: number;
    y: number;
    casos: CasoDelRango[];
  } | null>(null);
  const [casoPrevia, setCasoPrevia] = useState<CasoDelRango | null>(null);
  const [casoBloqueado, setCasoBloqueado] = useState<CasoDelRango | null>(null);
  const clicEnMarcador = useRef(0);
  const cerrarFijado = useCallback(() => {
    setFijado(null);
    setCasoPrevia(null);
    setCasoBloqueado(null);
  }, []);
  useEffect(() => {
    if (!siguiendo) cerrarFijado();
  }, [siguiendo, cerrarFijado]);
  // otra búsqueda: nada de la anterior (reproducción, foco, tarjetas) queda;
  // la línea de tiempo, que lo actualizaba, no está mientras carga
  useEffect(() => {
    if (!cargando) return;
    pausar();
    setViajeActivo(null);
    setCursorGrafico(null);
    setTarjetaCamion(null);
    cerrarFijado();
  }, [cargando, placa, desde, hasta, pausar, cerrarFijado]);
  // el caso enfocado en el mapa: la fila bajo el mouse, el marcador bajo el
  // mouse (un vistazo) o el elegido con un clic, en ese orden
  // lo enfocado desde afuera: lo de bajo el mouse o, si no, el lapso fijado
  const focoLapso = focoExterno ?? lapsoFijado;
  const casoFoco = casoPrevia ?? casoResaltado ?? focoLapso ?? casoBloqueado;
  const puntosCasos = useMemo(
    () =>
      siguiendo
        ? puntosDeCasos(
            // con un viaje enfocado, solo los síntomas que pasaron en él
            viajeActivo
              ? casosVisibles.filter(
                  (c) =>
                    c.desde <= viajeActivo.hasta && c.hasta >= viajeActivo.desde
                )
              : casosVisibles,
            pulsos,
            tiempos,
            umbralSinSenal,
            iconoDe
          )
        : [],
    // iconoDe cambia en cada render: depende de las definiciones, no de él
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siguiendo, casosVisibles, viajeActivo, pulsos, tiempos, umbralSinSenal]
  );
  // los juntos en pantalla se agrupan; el peor nivel se dibuja encima. Por
  // nivel entero de zoom: el zoom fino cambia ~10 veces por nivel al hacer zoom
  const zoomEntero = Math.max(0, Math.floor(zoom));
  const casosAgrupados = useMemo(
    () => agruparCasos(puntosCasos, zoomEntero),
    [puntosCasos, zoomEntero]
  );
  // cada marcador es una imagen compuesta; hasta que está lista no se dibuja
  // el marcador contrasta con el mapa (no con la página): claro sobre
  // satélite u oscuro, oscuro sobre un mapa claro
  const temaOscuro = marcadorOscuro(mapStyle);
  const imagenesSintomas = useImagenesSintomas(casosAgrupados, temaOscuro);
  const casosConImagen = useMemo(
    () =>
      casosAgrupados.flatMap((c) => {
        const imagen = imagenesSintomas.get(claveImagen(c, temaOscuro));
        return imagen ? [{ ...c, imagen }] : [];
      }),
    [casosAgrupados, imagenesSintomas, temaOscuro]
  );
  const puntoHover = casoBajoMouse
    ? casosAgrupados.find((p) => p.id === casoBajoMouse.id)
    : undefined;
  useEffect(() => {
    // al salir de Histórico o cambiar el rango, el hover se va con el caso
    if (casoBajoMouse && !puntoHover) {
      setCasoBajoMouse(null);
      setCasoResaltado(null);
    }
  }, [casoBajoMouse, puntoHover]);
  const finResaltado = useMemo(() => {
    if (!casoFoco || casoFoco.abierto) return null;
    const p = posicionEn(pulsos, tiempos, casoFoco.hasta, umbralSinSenal);
    if (!p) return null;
    const hex = COLOR_NIVEL[casoFoco.nivel] ?? COLOR_NIVEL[0];
    const n = Number.parseInt(hex.slice(1), 16);
    return {
      posicion: [p.longitude, p.latitude] as [number, number],
      color: [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255] as [
        number,
        number,
        number,
        number,
      ],
    };
  }, [casoFoco, pulsos, tiempos, umbralSinSenal]);
  // un lapso enfocado desde afuera: los marcadores con algún caso en ese
  // lapso; si no, el del caso enfocado (o el grupo que lo tiene)
  const lapsoExterno = focoLapso && casoFoco === focoLapso;
  let marcadoresEnfocados: string | string[] | null = null;
  if (lapsoExterno)
    marcadoresEnfocados = casosAgrupados
      .filter((p) =>
        p.miembros.some(
          (m) =>
            m.origen.desde <= focoLapso.hasta &&
            m.origen.hasta >= focoLapso.desde
        )
      )
      .map((p) => p.id);
  else if (casoFoco)
    marcadoresEnfocados =
      casosAgrupados.find((p) =>
        p.miembros.some((m) => m.origen.id === casoFoco.id)
      )?.id ?? null;
  const capaSintomas = casosConImagen.length
    ? [
        new SymptomLayer({
          id: "historic-symptoms",
          data: casosConImagen,
          // el marcador del caso enfocado (o el grupo que lo tiene)
          enfocado: marcadoresEnfocados,
          pickable: true,
          onClick: (info: {
            object?: { miembros: { origen: CasoDelRango }[] };
            x: number;
            y: number;
          }) => {
            if (!info.object) return;
            clicEnMarcador.current = Date.now();
            const casos = info.object.miembros.map((m) => m.origen);
            setFijado({ x: info.x, y: info.y, casos });
            setCasoPrevia(null);
            // uno solo: queda enfocado mientras la tarjeta esté abierta
            setCasoBloqueado(casos.length === 1 ? casos[0] : null);
            setCasoBajoMouse(null);
            setCasoResaltado(null);
          },
          onHover: (info: {
            object?: { id: string; cantidad: number; origen: CasoDelRango };
            x: number;
            y: number;
          }) => {
            setCasoBajoMouse(
              info.object ? { id: info.object.id, x: info.x, y: info.y } : null
            );
            setCasoResaltado(
              info.object?.cantidad === 1 ? info.object.origen : null
            );
          },
        }),
        // el síntoma bajo el mouse: dónde terminó su condición, un anillo en
        // su color (los que siguen abiertos no terminaron: sin anillo)
        ...(finResaltado
          ? [
              new ScatterplotLayer({
                id: "historic-symptom-fin",
                data: [finResaltado],
                getPosition: (d: typeof finResaltado) => d.posicion,
                getRadius: 6,
                radiusUnits: "pixels",
                stroked: true,
                filled: true,
                getFillColor: [255, 255, 255, 255],
                getLineColor: (d: typeof finResaltado) => d.color,
                getLineWidth: 2.5,
                lineWidthUnits: "pixels",
                parameters: { depthTest: false },
              }),
            ]
          : []),
      ]
    : [];
  // el recorrido en deck.gl (como los trayectos de Lugares): la línea con
  // sus flechas (recolocadas por nivel de zoom) y los tramos sin señal

  // por cada punto: el nivel de la condición abierta en su instante (-1 sin
  // caso), para pintar la línea como el gráfico
  const nivelesDe = useCallback(
    (inst: number[][]) =>
      inst.map((tramo) =>
        tramo.map((t) =>
          casos.reduce(
            (max, c) =>
              c.desde <= t && t < c.hasta ? Math.max(max, c.nivel) : max,
            -1
          )
        )
      ),
    [casos]
  );
  // el viaje bajo el cursor del gráfico: su línea, partida en sus huecos
  // un síntoma bajo el mouse manda sobre el viaje: se enfoca su tramo, de
  // donde empezó a donde terminó la condición
  const viajePartido = useMemo(() => {
    if (!siguiendo) return null;
    let i: number;
    let fin: number;
    if (casoFoco) {
      i = Math.max(pulsoAnterior(tiempos, casoFoco.desde), 0);
      fin = pulsoAnterior(tiempos, casoFoco.hasta) + 2;
    } else if (viajeActivo) {
      // hasta el primer pulso del tramo siguiente: se ve cómo empalma
      i = viajeActivo.i;
      fin = viajeActivo.j + 2;
    } else return null;
    return partirEnHuecos(
      pulsos.slice(i, fin),
      tiempos.slice(i, fin),
      umbralSinSenal
    );
  }, [siguiendo, casoFoco, viajeActivo, pulsos, tiempos, umbralSinSenal]);
  const caminoViaje = viajePartido?.tramos ?? null;
  // las flechas: con un viaje bajo el cursor, solo las suyas
  const flechasRuta = useMemo(
    () => (siguiendo ? flechasEnRuta(caminoViaje ?? tramos, zoomEntero) : []),
    [siguiendo, caminoViaje, tramos, zoomEntero]
  );
  // solo los datos se memorizan: las capas de deck.gl se crean en cada render.
  // Una capa que deck.gl ya finalizó (al pasar a pulsos) no se puede volver a
  // entregar: al volver a la línea fallaba con "assertion failed"
  const datosRuta = useMemo(
    () =>
      siguiendo
        ? {
            corridas: corridasPorDemora(tramos, tardios, nivelesDe(instantes)),
            viaje: viajePartido
              ? corridasPorDemora(
                  viajePartido.tramos,
                  viajePartido.tardios,
                  nivelesDe(viajePartido.instantes)
                )
              : null,
          }
        : null,
    [siguiendo, tramos, tardios, instantes, nivelesDe, viajePartido]
  );
  const capaRuta = datosRuta
    ? capasRuta(datosRuta.corridas, flechasRuta, datosRuta.viaje)
    : [];
  const capaSinSenal = siguiendo ? capasSinSenal(huecos, zoomEntero) : [];
  // el recorrido, el camión y los síntomas, en el orden de la tarjeta de
  // capas (arriba = encima) y sin las apagadas
  const capas = enOrdenDeDibujo(
    {
      camion: capasHist.visible("camion") ? capasRecorrido : [],
      sintomas: capasHist.visible("sintomas") ? capaSintomas : [],
      sinSenal: capasHist.visible("sinSenal") && !verPulsos ? capaSinSenal : [],
      ruta: capasHist.visible("ruta") && !verPulsos ? capaRuta : [],
    },
    capasHist.orden
  );
  const controles = (
    <HistoricPlayControls
      vivo={hayVivo ? { enVivo, onIrAVivo: irAVivo } : undefined}
      dict={dict}
      bloqueado={cargando}
      reproduccion={reproduccion}
      seguir={seguirCamion}
      suspendido={seguirSuspendido}
      onSeguir={setSeguirCamion}
      soloViaje={soloViaje}
      onSoloViaje={conViajes ? setSoloViaje : undefined}
      verPulsos={verPulsos}
      onVerPulsos={onVerPulsos}
      onDescargarCsv={
        // cargando, el botón se ve (bloqueado, como los demás)
        cargando || pulsos.length > 0
          ? () => {
              // las señales de lo que se ve (la ventana del navegador)
              const enVentana = pulsos.filter(
                (_, i) => tiempos[i] >= repDesde && tiempos[i] <= repHasta
              );
              if (enVentana.length === 0) return;
              handleDownloadCsv(enVentana, dict, {
                startDate: new Date(repDesde).toISOString(),
                endDate: new Date(repHasta).toISOString(),
              });
            }
          : undefined
      }
    />
  );
  // seguir al camión. Arrastrar el mapa lo suspende (se puede mirar otro
  // lado) hasta el próximo play, que vuelve a llevar la cámara al camión
  const centrarEnCamion = seguirCamion && siguiendo && !seguirSuspendido;
  const puntoRef = useRef(punto);
  puntoRef.current = punto;

  // centrar sin animar (durante la reproducción cambia en cada cuadro); en
  // medio de un zoom no: se pelearían, y se centra al terminar
  const centrar = useCallback(() => {
    const map = mapRef.current?.getMap();
    const p = puntoRef.current;
    if (!map || !p || map.isZooming()) return;
    map.jumpTo({ center: [p.longitude, p.latitude] });
  }, []);
  // antes de pintar (layout): el camión (deck.gl, en este render) y la
  // cámara se mueven en el mismo cuadro. Con useEffect la cámara llegaba un
  // cuadro después y el seguimiento se veía a tirones
  useLayoutEffect(() => {
    if (centrarEnCamion) centrar();
  }, [centrarEnCamion, punto, centrar]);

  // siguiendo: el zoom va al centro (donde está el camión), no al cursor;
  // un arrastre del usuario suspende el seguimiento
  useEffect(() => {
    if (!seguirCamion || !siguiendo) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    map.scrollZoom.enable({ around: "center" });
    map.touchZoomRotate.enable({ around: "center" });
    const alArrastrar = (e: { originalEvent?: unknown }) => {
      // solo los arrastres de la persona, no los movimientos del código
      if (e.originalEvent) setSeguirSuspendido(true);
    };
    // al terminar un zoom, de vuelta al camión; no con un lapso encuadrado
    // (el fin de su propio fitBounds lo sacaba del encuadre)
    const alTerminarZoom = () => {
      if (!seguirSuspendidoRef.current && !focoExternoRef.current) centrar();
    };
    map.on("dragstart", alArrastrar);
    map.on("zoomend", alTerminarZoom);
    return () => {
      map.off("dragstart", alArrastrar);
      map.off("zoomend", alTerminarZoom);
      // de vuelta al zoom de siempre, hacia el cursor
      map.scrollZoom.enable();
      map.touchZoomRotate.enable();
    };
  }, [seguirCamion, siguiendo, centrar]);
  // siguiendo al camión, un lapso enfocado desde afuera encuadra su tramo
  // entero (de dónde empezó a dónde terminó); al soltarlo, vuelve al camión
  const tieneFoco = focoLapso !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !siguiendo || !seguirCamion) return;
    if (!focoLapso) {
      if (!seguirSuspendidoRef.current) centrar();
      return;
    }
    const tramo = pulsos.filter((_, i) => {
      const t = tiempos[i];
      return t >= focoLapso.desde && t <= focoLapso.hasta;
    });
    if (tramo.length === 0) return;
    const lngs = tramo.map((p) => p.longitude);
    const lats = tramo.map((p) => p.latitude);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 80, duration: 600, maxZoom: 16 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoLapso?.desde, focoLapso?.hasta, tieneFoco, seguirCamion, siguiendo]);
  const seguirSuspendidoRef = useRef(seguirSuspendido);
  const focoExternoRef = useRef(focoLapso);
  focoExternoRef.current = focoLapso;
  seguirSuspendidoRef.current = seguirSuspendido;

  // play (o volver a prender "seguir") retoma el seguimiento
  useEffect(() => {
    if (reproduccion.reproduciendo) setSeguirSuspendido(false);
  }, [reproduccion.reproduciendo]);
  useEffect(() => {
    setSeguirSuspendido(false);
  }, [seguirCamion]);

  // estables: así la línea de tiempo (memo) no se redibuja al hacer zoom
  const alCambiarVentana = useCallback(
    ({ desde, hasta }: { desde: number; hasta: number }) =>
      setVentana((prev) =>
        prev?.desde === desde && prev?.hasta === hasta ? prev : { desde, hasta }
      ),
    []
  );
  // quien llama lo da estable (la línea de tiempo es memo)
  const ventanaForzada = ventanaExterna;
  // al elegirlo, el cabezal va a su inicio (en pausa)
  const { pausar: pausarRep, setT: llevarCabezal } = reproduccion;
  useEffect(() => {
    if (!ventanaForzada) return;
    pausarRep();
    llevarCabezal(ventanaForzada.desde);
  }, [ventanaForzada, pausarRep, llevarCabezal]);
  const alMoverCabezal = useCallback(() => setSeguirSuspendido(false), []);
  const rangoDesde = Date.parse(historico.desde);
  const rangoHasta = Date.parse(historico.hasta);
  let lineaDeTiempo: ReactNode = null;
  if (cargando) lineaDeTiempo = <HistoricTimelineSkeleton />;
  else if (siguiendo && pulsos.length > 0)
    lineaDeTiempo = (
      <HistoricTimeline
        dict={dict}
        pulsos={pulsos}
        tiempos={tiempos}
        huecos={huecosDelRango}
        casos={casos}
        rangoDesde={rangoDesde}
        rangoHasta={rangoHasta}
        desde={repDesde}
        hasta={repHasta}
        reproduccion={reproduccion}
        onVentana={alCambiarVentana}
        resaltado={casoFoco}
        // mover el cabezal retoma el seguimiento (como play): la cámara va
        // al camión en ese instante
        onMoverCabezal={alMoverCabezal}
        onViajeActivo={setViajeActivo}
        onCursor={setCursorGrafico}
        cursorExterno={focoEnTiempo?.desde ?? null}
        ventanaForzada={ventanaForzada}
        soloViaje={soloViaje}
        conViajes={conViajes}
      />
    );

  const tarjetas = (
    <>
      {tarjetaCamion && siguiendo && puntoVisto && (
        <MapTooltip
          left={tarjetaCamion.x}
          top={tarjetaCamion.y}
          // MapTooltip avisa el cierre con null (y el arrastre con una función)
          setHoverInfo={(v: unknown) => {
            if (v === null || v === undefined) setTarjetaCamion(null);
          }}
        >
          <div onClick={(e) => e.stopPropagation()}>
            {/* sigue al cabezal: reproduciendo, la tarjeta se actualiza */}
            {tarjetaVehiculo ? (
              <PinTooltip
                object={vehiculoEnPunto(
                  puntoVisto,
                  placa,
                  pulsos[
                    Math.max(
                      pulsoAnterior(tiempos, tVisto ?? reproduccion.t),
                      0
                    )
                  ]?.tripid ?? null,
                  nivelEnPunto,
                  casos.filter((c) => c.desde <= tPunto && tPunto < c.hasta),
                  tarjetaVehiculo.gps_provider ?? null
                )}
                dict={dict}
              />
            ) : (
              <PulseTooltip
                object={{
                  properties: {
                    icu_code: nivelEnPunto,
                    asset_id: puntoVisto.assetid || placa,
                    rotation: puntoVisto.heading,
                    latitude: puntoVisto.latitude,
                    longitude: puntoVisto.longitude,
                    speed: puntoVisto.speed,
                    timestamp: puntoVisto.timestamp,
                    signal_label:
                      puntoVisto.sinSenal != null
                        ? `${tr("geographic_view.historic.no_signal", dict)} · ${duracionHueco(puntoVisto.sinSenal)}`
                        : null,
                  },
                }}
                dict={dict}
              />
            )}
          </div>
        </MapTooltip>
      )}
      {puntoHover && casoBajoMouse && (
        <div
          className="pointer-events-none absolute z-50"
          style={{ left: casoBajoMouse.x, top: casoBajoMouse.y - 14 }}
        >
          {puntoHover.cantidad > 1 ? (
            <TarjetaGrupo
              casos={puntoHover.miembros.map((m) => m.origen)}
              dict={dict}
              iconoDe={iconoDe}
            />
          ) : (
            <TarjetaCaso
              caso={puntoHover.origen}
              velocidad={puntoHover.velocidad}
              dict={dict}
              tipoIcono={iconoDe(puntoHover.origen.nombre)}
              retraso={retrasoEnCaso(
                pulsos,
                puntoHover.origen.desde,
                puntoHover.origen.hasta
              )}
            />
          )}
        </div>
      )}
      {fijado && siguiendo && (
        <TarjetaFijada
          // otra tarjeta, otra posición inicial (MapTooltip la guarda)
          key={`${fijado.x},${fijado.y}`}
          x={fijado.x}
          y={fijado.y}
          casos={fijado.casos}
          dict={dict}
          iconoDe={iconoDe}
          velocidadDe={(c) =>
            puntosCasos.find((p) => p.id === c.id)?.velocidad ?? null
          }
          retrasoDe={(c) => retrasoEnCaso(pulsos, c.desde, c.hasta)}
          bloqueado={casoBloqueado?.id ?? null}
          onPrevia={setCasoPrevia}
          onBloquear={setCasoBloqueado}
          onCerrar={cerrarFijado}
        />
      )}
    </>
  );
  const barraInferior = (
    // la línea de tiempo y, a su derecha, el panel de capas (se
    // esconde y se vuelve a abrir con su botón)
    <div className="z-50 flex shrink-0 items-stretch">
      <div className="min-w-0 flex-1">{lineaDeTiempo}</div>
      {verPanelCapas ? (
        <div className="shrink-0 border-t border-l border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800/50">
          <HistoricLayersCard
            embebida
            dict={dict}
            orden={capasHist.orden}
            visible={capasHist.visible}
            conteos={{
              camion: punto ? 1 : 0,
              sintomas: casosAgrupados.length,
              ruta: pulsos.length,
              sinSenal: huecos.length,
            }}
            onAlternar={capasHist.alternar}
            onReordenar={capasHist.reordenar}
            onOcultar={() => setVerPanelCapas(false)}
          />
        </div>
      ) : (
        <button
          type="button"
          data-abrir-capas
          onClick={() => setVerPanelCapas(true)}
          aria-label={tr("geographic_view.layers.historic_show", dict)}
          title={tr("geographic_view.layers.historic_show", dict)}
          className="flex w-9 shrink-0 items-start justify-center border-t border-l border-gray-200 bg-white pt-2 text-gray-500 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400 dark:hover:text-white"
        >
          <TbStack2 className="h-5 w-5" />
        </button>
      )}
    </div>
  );
  return {
    enVivo,
    recorrido,
    carga: {
      cargando,
      error: !!recorrido.error,
      reintentar: pedido.retry,
      sintomas: cargaSintomas,
    },
    ventana: { desde: repDesde, hasta: repHasta },
    capas,
    tarjetas,
    controles: lineaDeTiempo ? controles : null,
    barraInferior: lineaDeTiempo ? barraInferior : null,
    alClicMapa: () => {
      if (Date.now() - clicEnMarcador.current > 300) {
        cerrarFijado();
        setTarjetaCamion(null);
      }
    },
  };
}

/**
 * El camión en un instante como lo muestra la tarjeta del vehículo de la
 * vista general: lo que se sabe de ese momento (posición, velocidad, viaje,
 * condición y síntomas abiertos, sin señal) y lo fijo del vehículo.
 */
function vehiculoEnPunto(
  punto: PuntoVehiculo,
  placa: string,
  viaje: string | null,
  nivel: number,
  abiertos: CasoDelRango[],
  gpsProvider: string | null
): MapPositionProperties {
  return {
    properties: {
      asset_id: punto.assetid || placa,
      trip_id: viaje,
      timestamp: punto.timestamp,
      latitude: punto.latitude,
      longitude: punto.longitude,
      speed: Math.round(punto.speed),
      heading: punto.heading,
      location: punto.location,
      symptoms_condition: nivel,
      associate_symptoms: abiertos.map((c) => ({ symptom_name: c.nombre })),
      gps_provider: gpsProvider,
      // en un hueco: "Sin señal · hace N min" contado desde ese instante
      // (offlineLabel lo cuenta hasta ahora: se corre el inicio)
      signal:
        punto.sinSenal != null
          ? {
              state: "offline",
              offline_since: new Date(
                Date.now() - punto.sinSenal * 60_000
              ).toISOString(),
            }
          : null,
    },
  } as unknown as MapPositionProperties;
}
