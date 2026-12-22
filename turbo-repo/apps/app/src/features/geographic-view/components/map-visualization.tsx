"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { PinLayer as PinCamion } from "./layers/pin_layer";
import "mapbox-gl/dist/mapbox-gl.css"; // for the base style of mapbox maps
import type { PickingInfo } from "@deck.gl/core";
import { PinLayer } from "./layers/pin_layer_clustered";
import { useSearchParams } from "next/navigation";
import {
  MapPosition,
  MapPositionProperties,
  MapPositionResume,
} from "../types/map";
import Filters from "./filters";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import MapTooltip from "./map-tooltip";
import PinTooltip from "./tooltips/pin-tooltip";
import { pinWithSignal } from "../utils/signal-tooltip";
import MapStyleSelector from "./map-style-selector";
import MapLayersCard, {
  capasDeVista,
  useCapasMapa,
  type CapaMapa,
} from "./map-layers-card";
import {
  PlaceBadgeTooltip,
  PlacesEditorOverlays,
  PlacesMapLayers,
  hayBorrador,
  usePlacesEnMapa,
} from "@/features/places";
import { MapRef } from "react-map-gl";
import MapVisualizationGeneric from "@/features/map-visualization/map-visualization";
import {
  historicoListo,
  useGeographicProfile,
} from "../profiles/geographic-profile-context";
import { useHistoricPulse } from "@/features/signal-history/hooks/use-historic-pulse";
import { tr } from "@/features/i18n/tr.service";
import HistoricStatus from "./historic/historic-status";
import { PARAM_PLACA, useEscribirEnUrl } from "../profiles/historic-url-sync";
import HistoricTimeline from "./historic/historic-timeline";
import HistoricPlayControls from "./historic/historic-play-controls";
import {
  puntosDeCasos,
  TarjetaCaso,
  TarjetaGrupo,
} from "./historic/historic-symptom-markers";
import { agruparCasos } from "./historic/agrupar-casos";
import { claveImagen, useImagenesSintomas } from "./historic/compose-icono";
import { SymptomLayer } from "./layers/symptom_layer";
import { useIconosSintomas } from "./historic/historic-sintomas";
import HistoricBreadcrumb from "./historic/historic-breadcrumb";
import { useModoLinea } from "./historic/use-modo-linea";
import { useUmbralSinSenal } from "./historic/use-umbral-sin-senal";
import {
  useCasosDelRango,
  type CasoDelRango,
} from "./historic/use-casos-del-rango";
import HistoricRouteLayers from "./historic/historic-route-layers";
import {
  duracionHueco,
  partirEnHuecos,
  posicionEn,
  pulsoAnterior,
  useReproduccion,
} from "./historic/historic-playback";

import MapNotch from "./map-notch/map-notch";
import { PlacesI18nProvider } from "@/features/places/i18n/places-i18n";
import MapControlsFrame from "./map-controls-frame";
import PlacesPermissionDebug from "./places-permission-debug";
import {
  DEBUG_PERMISO_LUGARES,
  usePermisoEditorLugares,
  usePermisoVerLugares,
} from "../profiles/places-permission";
import PlacesFloatingOverlay from "./places-overlay/places-floating-overlay";
import { SlidePanel } from "./places-overlay/panel-motion";

type MapVisualizationProps = {
  mapPositions: MapPosition[] | null;
  dict: I18nRecord;
  mapPositionsResume: MapPositionResume;
  isLoading: boolean;
};

import {
  center_in_bounds,
  flyTo,
  panTo,
  zoomToVehicle,
} from "@/features/map-visualization/map-view-utils";

export default function MapVisualization({
  mapPositions,
  dict,
  isLoading,
}: Readonly<MapVisualizationProps>) {
  const [hoverInfo, setHoverInfo] =
    useState<PickingInfo<MapPositionProperties>>();
  const [positions, setPositions] = useState<MapPosition[]>([]);
  const [originalPositions, setOriginalPositions] = useState<MapPosition[]>([]);
  const [mapStyle, setMapStyle] = useState("satellite");
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("licensePlate") || "");

  const [zoom, setZoom] = useState(2);

  const mapRef = useRef<MapRef | null>(null);
  const { activeView, setActiveView, historico, setHistorico } =
    useGeographicProfile();
  const escribirEnUrl = useEscribirEnUrl();
  // Histórico: hasta tener patente y rango se ve la flota (para elegir un
  // vehículo con un clic); con ambos, solo ese vehículo y las geocercas
  const historicMode = activeView === "historic";
  const siguiendo = historicMode && historicoListo(historico);
  const recorrido = useHistoricPulse(
    siguiendo ? historico.placa.trim() : "",
    siguiendo ? historico.desde : "",
    siguiendo ? historico.hasta : ""
  );
  // sin permiso para ver Lugares (rol de Lugares en Ajustes › Equipo) no hay
  // editor ni geocercas en el mapa, y nada se pide al modulith
  const verLugares = usePermisoVerLugares();
  const placesMode = verLugares && activeView === "places";
  // barra "Capas": qué se dibuja; en la vista general las geocercas (forma y
  // nombre) se ven, solo lectura, bajo los camiones mientras estén activas
  const [capas, setCapa] = useCapasMapa();
  const geocercasEnGeneral = verLugares && !placesMode && capas.geocercas;
  const puedeEditarLugares = usePermisoEditorLugares();
  const lugares = usePlacesEnMapa(mapRef, {
    dict,
    editando: placesMode,
    verGeocercas: placesMode || geocercasEnGeneral,
    puedeEditar: puedeEditarLugares,
    // los badges siguen la barra "Capas"; los trayectos, solo en Lugares
    nombres: {
      geocercas: capas.geocercas,
      trayectos: placesMode && capas.trayectos,
    },
    mapStyle,
    zoom,
  });
  const places = lugares.ws;

  // el formulario de un lugar o trayecto: ahí los camiones se ocultan, pero la
  // capa "Vehículos" sigue en la barra para volver a encenderlos
  const editandoForm =
    placesMode && (places.modo === "lugar" || places.modo === "trayecto");
  const [vehiculosEnForm, setVehiculosEnForm] = useState(false);
  useEffect(() => {
    if (!editandoForm) setVehiculosEnForm(false);
  }, [editandoForm]);
  const capasVisibles = editandoForm
    ? { ...capas, vehiculos: vehiculosEnForm }
    : capas;
  const cambiarCapa = (capa: CapaMapa, ver: boolean) => {
    if (capa === "vehiculos" && editandoForm) setVehiculosEnForm(ver);
    else setCapa(capa, ver);
  };

  // tras recargar con un lugar o trayecto a medio editar: volver a Lugares
  // (el editor retoma el borrador al abrirse)
  const borradorRevisado = useRef<string | null>(null);
  useEffect(() => {
    if (
      !places.storageScope ||
      !verLugares ||
      !puedeEditarLugares ||
      borradorRevisado.current === places.storageScope
    )
      return;
    borradorRevisado.current = places.storageScope;
    if (!placesMode && hayBorrador("geografico", places.storageScope))
      setActiveView("places");
  }, [
    verLugares,
    puedeEditarLugares,
    placesMode,
    setActiveView,
    places.storageScope,
  ]);

  useEffect(() => {
    // Lugares y el seguimiento de Histórico sueltan la flota entera (estado y
    // tooltip): nada de ella queda vivo mientras no se vea
    if (placesMode || siguiendo) {
      setPositions([]);
      setOriginalPositions([]);
      setHoverInfo(undefined);
      return;
    }
    if (mapPositions) {
      setPositions(mapPositions);
      setOriginalPositions(mapPositions);
    }
  }, [placesMode, siguiendo, mapPositions]);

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
  const umbralSinSenal = useUmbralSinSenal(historicMode);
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
  // dónde va la línea de tiempo; se recuerda en este navegador
  const [modoLinea, setModoLinea] = useModoLinea();
  const { setT: moverCabezal, pausar } = reproduccion;
  // al terminar de cargar: pausado, en el último pulso
  useEffect(() => {
    if (recorrido.isLoading) return;
    pausar();
    moverCabezal(ultimoPulso);
  }, [recorrido.isLoading, ultimoPulso, moverCabezal, pausar]);
  // el camión en el instante del cabezal, entre pulsos si hace falta
  const punto = useMemo(
    () => posicionEn(pulsos, tiempos, reproduccion.t, umbralSinSenal),
    [pulsos, tiempos, reproduccion.t, umbralSinSenal]
  );
  // el trayecto que se dibuja: solo el de la ventana
  // los huecos de todo el rango (el gráfico los muestra fuera de la ventana)
  const huecosDelRango = useMemo(
    () => partirEnHuecos(pulsos, tiempos, umbralSinSenal).huecos,
    [pulsos, tiempos, umbralSinSenal]
  );
  // los síntomas del vehículo en el rango, para el gráfico
  const { casos } = useCasosDelRango(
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
  // partido donde no hubo señal: los huecos no se unen con línea recta
  const { tramos, huecos } = useMemo(() => {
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

  // al terminar de cargar, encuadrar el recorrido
  useEffect(() => {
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

  useEffect(() => {
    setSearch(searchParams.get("licensePlate") || "");
  }, [searchParams.get("licensePlate")]);

  // cerrar Lugares no mueve la cámara: el encuadre de los camiones es para
  // cuando cargan, no para la vuelta desde Lugares
  const veniaDeLugares = useRef(placesMode);
  useEffect(() => {
    const salioDeLugares = veniaDeLugares.current && !placesMode;
    veniaDeLugares.current = placesMode;
    if (placesMode || salioDeLugares) return;
    if (
      !isLoading &&
      mapRef.current &&
      mapPositions &&
      mapPositions.length > 0
    ) {
      center_in_bounds(positions || [], mapRef.current, isLoading);
    }
  }, [isLoading, placesMode, mapRef.current]);

  useEffect(() => {
    if (search && search != "") {
      const filteredPositions = originalPositions.filter((position: any) =>
        position.asset_id.toLowerCase().includes(search.toLowerCase())
      );
      setPositions(filteredPositions || []);
      if (filteredPositions && filteredPositions.length > 0 && mapRef.current) {
        center_in_bounds(filteredPositions, mapRef.current, false);
      }
    } else if (originalPositions.length != positions.length) {
      setPositions(originalPositions);
    }
  }, [search, originalPositions]);

  const onPinClick = useCallback(
    ({ object, viewport }: { object: any; viewport: any }) => {
      // Only show tooltip for non-clustered pins
      if (!object.properties.cluster && mapRef.current) {
        const coordinates: [number, number] = [
          object.geometry.coordinates[0],
          object.geometry.coordinates[1],
        ];
        // Zoom in only when the filters leave this vehicle on its own
        if (positions.length === 1) {
          zoomToVehicle(mapRef.current, coordinates);
        } else {
          flyTo(mapRef.current, coordinates);
        }
        setHoverInfo({
          object,
          x: viewport.width / 2, // Center horizontally
          y: viewport.height / 2, // Center vertically + offset down by 100px
        } as PickingInfo<MapPositionProperties>);
      } else {
        if (mapRef.current) {
          flyTo(
            mapRef.current,
            [object.geometry.coordinates[0], object.geometry.coordinates[1]],
            zoom + 2
          );
        }
        setHoverInfo(undefined);
      }
    },
    [setHoverInfo, zoom, positions.length]
  );

  const capasNombres = lugares.capasNombres;

  const alCambioZoom = useCallback((z: number) => {
    const next = Math.round((z || 2) * 10) / 10;
    setZoom((prev) => (prev === next ? prev : next));
  }, []);

  // los badges van primero: los camiones, encima
  // siguiendo un vehículo los nombres de las geocercas no van: se dibujan
  // encima de todo (deck.gl) y taparían el recorrido y el camión; las formas
  // sí, debajo del recorrido
  const capasGeocercas =
    (placesMode || geocercasEnGeneral) && !siguiendo ? capasNombres : [];
  // Histórico con patente puesta: solo ese vehículo, aunque falte el rango
  const placaHistorico = historicMode
    ? historico.placa.trim().toLowerCase()
    : "";
  const posicionesVisibles = useMemo(
    () =>
      placaHistorico
        ? positions.filter(
            (p) =>
              String(p.asset_id ?? "")
                .trim()
                .toLowerCase() === placaHistorico
          )
        : positions,
    [positions, placaHistorico]
  );
  // al elegir la patente, centrar ese vehículo (sin zoom) una sola vez: el mapa
  // queda libre (ni las recargas de la flota ni el rango vuelven a centrarlo)
  const unico = posicionesVisibles.length === 1 ? posicionesVisibles[0] : null;
  const placaEncuadrada = useRef("");
  useEffect(() => {
    if (!placaHistorico) {
      placaEncuadrada.current = "";
      return;
    }
    if (placaEncuadrada.current === placaHistorico || !unico || !mapRef.current)
      return;
    placaEncuadrada.current = placaHistorico;
    panTo(mapRef.current, [unico.longitude, unico.latitude], 600);
  }, [placaHistorico, unico]);

  const verVehiculos =
    !placesMode &&
    !siguiendo &&
    capas.vehiculos &&
    posicionesVisibles.length > 0;
  // el nivel más alto de los síntomas abiertos en el instante del camión
  const tPunto = punto ? Date.parse(punto.timestamp) : Number.NaN;
  const nivelEnPunto = casos.reduce(
    (max, c) =>
      c.desde <= tPunto && tPunto < c.hasta ? Math.max(max, c.nivel) : max,
    0
  );
  const capasRecorrido = siguiendo
    ? [
        // la línea y sus flechas van en HistoricRouteLayers (como un
        // trayecto de Lugares); aquí, el camión en el instante del cabezal
        new PinCamion({
          id: "historic-truck",
          data: punto ? [punto] : [],
          // con un síntoma abierto en ese instante, el camión se ve como en
          // vivo con ese síntoma: la cara de su nivel y el ícono de condición
          faceCondition: Math.max(nivelEnPunto, 1),
          symptomCondition: nivelEnPunto,
          // en un hueco: gris, con cuánto lleva sin señal
          offline: punto?.sinSenal != null,
          label:
            punto?.sinSenal != null
              ? `${tr("geographic_view.historic.no_signal", dict)} · ${duracionHueco(punto.sinSenal)}`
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
  const puntosCasos = useMemo(
    () =>
      siguiendo
        ? puntosDeCasos(casosVisibles, pulsos, tiempos, umbralSinSenal, iconoDe)
        : [],
    // iconoDe cambia en cada render: depende de las definiciones, no de él
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siguiendo, casosVisibles, pulsos, tiempos, umbralSinSenal]
  );
  // los juntos en pantalla se agrupan; el peor nivel se dibuja encima
  const casosAgrupados = useMemo(
    () => agruparCasos(puntosCasos, zoom),
    [puntosCasos, zoom]
  );
  // cada marcador es una imagen compuesta; hasta que está lista no se dibuja
  const imagenesSintomas = useImagenesSintomas(casosAgrupados);
  const casosConImagen = useMemo(
    () =>
      casosAgrupados.flatMap((c) => {
        const imagen = imagenesSintomas.get(claveImagen(c));
        return imagen ? [{ ...c, imagen }] : [];
      }),
    [casosAgrupados, imagenesSintomas]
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
  const capaSintomas = casosConImagen.length
    ? [
        new SymptomLayer({
          id: "historic-symptoms",
          data: casosConImagen,
          pickable: true,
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
      ]
    : [];
  const layers = [
    ...capasGeocercas,
    ...capasRecorrido,
    ...capaSintomas,
    ...(verVehiculos
      ? [
          new PinLayer({
            data: posicionesVisibles,
            zoom: zoom,
            onClick: ({ object, viewport }: { object: any; viewport: any }) => {
              onPinClick({ object, viewport });
            },
            updateTriggers: {
              data: posicionesVisibles,
            },
            pickable: !editandoForm,
          }),
        ]
      : []),
  ];

  const controles = (
    <HistoricPlayControls
      dict={dict}
      reproduccion={reproduccion}
      seguir={seguirCamion}
      suspendido={seguirSuspendido}
      onSeguir={setSeguirCamion}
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
  useEffect(() => {
    if (centrarEnCamion) centrar();
  }, [centrarEnCamion, punto, centrar]);

  // siguiendo: el zoom va al centro (donde está el camión), no al cursor;
  // un arrastre del usuario suspende el seguimiento
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !seguirCamion || !siguiendo) return;
    map.scrollZoom.enable({ around: "center" });
    map.touchZoomRotate.enable({ around: "center" });
    const alArrastrar = (e: { originalEvent?: unknown }) => {
      // solo los arrastres de la persona, no los movimientos del código
      if (e.originalEvent) setSeguirSuspendido(true);
    };
    const alTerminarZoom = () => {
      if (!seguirSuspendidoRef.current) centrar();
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
  const seguirSuspendidoRef = useRef(seguirSuspendido);
  seguirSuspendidoRef.current = seguirSuspendido;

  // play (o volver a prender "seguir") retoma el seguimiento
  useEffect(() => {
    if (reproduccion.reproduciendo) setSeguirSuspendido(false);
  }, [reproduccion.reproduciendo]);
  useEffect(() => {
    setSeguirSuspendido(false);
  }, [seguirCamion]);

  const lineaDeTiempo =
    siguiendo && pulsos.length > 0 ? (
      <HistoricTimeline
        dict={dict}
        pulsos={pulsos}
        tiempos={tiempos}
        huecos={huecosDelRango}
        casos={casos}
        rangoDesde={Date.parse(historico.desde)}
        rangoHasta={Date.parse(historico.hasta)}
        desde={repDesde}
        hasta={repHasta}
        reproduccion={reproduccion}
        onVentana={({ desde, hasta }) =>
          setVentana((prev) =>
            prev?.desde === desde && prev?.hasta === hasta
              ? prev
              : { desde, hasta }
          )
        }
        modo={modoLinea}
        onModo={setModoLinea}
        resaltado={casoResaltado}
        // mover el cabezal retoma el seguimiento (como play): la cámara va
        // al camión en ese instante
        onMoverCabezal={() => setSeguirSuspendido(false)}
      />
    ) : null;

  return (
    // el mapa y, a su lado, la barra de Lugares: al abrirla el mapa se
    // angosta (su centro sigue siendo el de lo que se ve) y sus controles se
    // mueven con su borde
    // isolate: el mapa es su propia capa, así ningún z de adentro (controles,
    // filtros, la barra de Lugares) queda sobre la barra superior y sus menús
    <PlacesI18nProvider dict={dict}>
      {/* en Histórico, el encabezado dice qué se busca: Histórico · patente */}
      {historicMode && (
        <HistoricBreadcrumb dict={dict} placa={historico.placa} />
      )}
      <div className="isolate flex h-full w-full overflow-hidden">
        {/* el mapa y, acoplada debajo, la línea de tiempo de Histórico */}
        <div className="flex h-full min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 w-full flex-1 overflow-hidden">
            <MapVisualizationGeneric
              rounded={false}
              mapStyle={
                mapStyle as
                  | "satellite"
                  | "streets"
                  | "dark"
                  | "light"
                  | "outdoors"
                  | "hybrid"
              }
              layers={layers}
              isLoading={false}
              mapRef={mapRef}
              onZoomChange={alCambioZoom}
              {...lugares.propsMapa}
            >
              {placesMode || geocercasEnGeneral ? (
                <PlacesMapLayers
                  ws={places}
                  vistaGeneral={geocercasEnGeneral}
                  ocultar={{
                    geocercas: !capas.geocercas,
                    trayectos: !capas.trayectos,
                  }}
                />
              ) : null}
              {siguiendo && (
                <HistoricRouteLayers
                  dict={dict}
                  tramos={tramos}
                  huecos={huecos}
                />
              )}
            </MapVisualizationGeneric>
            {/* todos los controles a 20 px del borde; con Lugares abierto, a su lado */}
            <MapControlsFrame
              topLeft={
                // filtros de camiones: se van en Lugares (no hay camiones) y en
                // Histórico (se busca desde la barra de filtros de la página)
                <SlidePanel show={!placesMode && !historicMode} from="left">
                  <Filters
                    dict={dict}
                    originalPositions={originalPositions}
                    setPositions={setPositions}
                    className="p-0"
                  />
                </SlidePanel>
              }
              topCenter={
                // Histórico: qué falta (patente y rango) o cómo va la búsqueda
                historicMode ? (
                  <HistoricStatus
                    dict={dict}
                    historico={historico}
                    cargando={recorrido.isLoading}
                    senales={recorrido.positions.length}
                    error={!!recorrido.error}
                  />
                ) : undefined
              }
              topRight={
                <>
                  {/* dejar Lugares con cambios sin guardar: igual que su ✕ */}
                  <MapNotch dict={dict} alSalirDeLugares={places.pedirSalir} />
                  {/* capas, justo bajo los botones de vistas */}
                  {/* Histórico sin permiso de Lugares: no hay capas que apagar */}
                  {!(historicMode && !verLugares) && (
                    <MapLayersCard
                      dict={dict}
                      capas={capas}
                      disponibles={capasDeVista(activeView, verLugares)}
                      onCambiar={setCapa}
                    />
                  )}
                </>
              }
              bottomLeft={
                <>
                  {/* solo con NEXT_PUBLIC_DEBUG_PLACES_PERMISSION=true: probar Lugares sin el permiso */}
                  {DEBUG_PERMISO_LUGARES && (
                    <PlacesPermissionDebug dict={dict} />
                  )}
                  <MapStyleSelector
                    dict={dict}
                    selectedStyle={mapStyle}
                    setSelectedStyle={setMapStyle}
                  />
                </>
              }
            />
            {/* menús y barras de dibujo: sobre el mapa, en sus coordenadas */}
            {placesMode && <PlacesEditorOverlays ws={places} dict={dict} />}
            {/* vista general: nombre y categorías de la geocerca bajo el mouse */}
            {geocercasEnGeneral && places.tooltipBadge && (
              <PlaceBadgeTooltip
                badge={places.tooltipBadge.badge}
                x={places.tooltipBadge.x}
                y={places.tooltipBadge.y}
              />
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
                  />
                )}
              </div>
            )}
            {hoverInfo && !placesMode && !siguiendo && (
              <MapTooltip
                left={hoverInfo.x}
                top={hoverInfo.y}
                setHoverInfo={setHoverInfo}
              >
                <PinTooltip
                  object={pinWithSignal(hoverInfo.object, mapPositions)}
                  dict={dict}
                  onLoadHistoric={(placa) => {
                    setHoverInfo(undefined);
                    // la patente va a la barra de filtros; con el rango que
                    // ya tenga (o el que se elija ahí) busca
                    // y el mapa filtra ya, sin esperar a la URL: solo ese
                    // vehículo, centrado
                    setHistorico({ placa: placa.trim().toUpperCase() });
                    escribirEnUrl({ [PARAM_PLACA]: placa });
                    setActiveView("historic");
                  }}
                />
              </MapTooltip>
            )}
            {/* Histórico: la línea de tiempo sobre el mapa (flotante o a lo ancho) */}
            {/* play, velocidad y seguir: flotan sobre la barra, dentro del
                mapa (acoplada, la barra está fuera: van al pie del mapa) */}
            {lineaDeTiempo && modoLinea === "flotante" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-48">
                {controles}
                <div className="w-full max-w-3xl">{lineaDeTiempo}</div>
              </div>
            )}
            {lineaDeTiempo && modoLinea === "ancho" && (
              // el mismo margen que los controles del mapa (p-5: 20 px)
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-5">
                {controles}
                {lineaDeTiempo}
              </div>
            )}
            {lineaDeTiempo && modoLinea === "acoplada" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-5 z-50 flex justify-center">
                {controles}
              </div>
            )}
          </div>
          {lineaDeTiempo && modoLinea === "acoplada" && (
            <div className="z-50 shrink-0">{lineaDeTiempo}</div>
          )}
        </div>
        <PlacesFloatingOverlay dict={dict} ws={places} show={placesMode} />
      </div>
    </PlacesI18nProvider>
  );
}
