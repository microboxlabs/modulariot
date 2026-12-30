"use client";

import {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react";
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
import HistoricStatus from "./historic/historic-status";
import HistoricLoadPill from "./historic/historic-load-pill";
import { PARAM_PLACA, useEscribirEnUrl } from "../profiles/historic-url-sync";
import HistoricBreadcrumb from "./historic/historic-breadcrumb";
import { useHistoricoMapa } from "./historic/use-historico-mapa";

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
  // el vehículo en vivo de la patente del histórico (sus datos fijos)
  const vehiculoVivo = historicMode
    ? mapPositions?.find(
        (p) =>
          String(p.asset_id ?? "")
            .trim()
            .toLowerCase() === historico.placa.trim().toLowerCase()
      )
    : undefined;
  // Histórico: el recorrido, el camión y los síntomas
  const historicoMapa = useHistoricoMapa({
    activo: siguiendo,
    placa: historico.placa,
    desde: historico.desde,
    hasta: historico.hasta,
    mapRef,
    zoom,
    mapStyle,
    dict,
    umbralActivo: historicMode,
    // el clic en el camión: la misma tarjeta del vehículo que en la vista
    // general, en el instante del cabezal
    tarjetaVehiculo: {
      gps_provider: vehiculoVivo
        ? ((vehiculoVivo as { gps_provider?: string }).gps_provider ??
          vehiculoVivo.telcom_gps_provider ??
          null)
        : null,
    },
  });
  const recorrido = historicoMapa.recorrido;
  const layers = [
    ...capasGeocercas,
    ...historicoMapa.capas,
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
              // un clic en el mapa (no en un marcador) cierra la tarjeta fijada
              onMapClick={
                lugares.propsMapa.onMapClick ?? historicoMapa.alClicMapa
              }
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
                siguiendo && (
                  <HistoricLoadPill
                    dict={dict}
                    placa={historico.placa}
                    senales={recorrido.positions.length}
                    carga={historicoMapa.carga}
                  />
                )
              }
              topRight={
                <>
                  {/* Histórico: guía en la barra de filtros, estado en el header */}
                  {historicMode && (
                    <HistoricStatus
                      dict={dict}
                      historico={historico}
                      cargando={recorrido.isLoading}
                      senales={recorrido.positions.length}
                      metros={recorrido.positions.reduce(
                        (m, p) => m + (Number(p.distance) || 0),
                        0
                      )}
                      error={!!recorrido.error}
                    />
                  )}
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
            {historicoMapa.tarjetas}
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
            {/* Histórico: play, velocidad y seguir flotan al pie del mapa; la
                línea de tiempo va debajo, fuera de él */}
            {historicoMapa.controles && (
              <div className="pointer-events-none absolute inset-x-0 bottom-5 z-50 flex justify-center">
                {historicoMapa.controles}
              </div>
            )}
          </div>
          {historicoMapa.barraInferior}
        </div>
        <PlacesFloatingOverlay dict={dict} ws={places} show={placesMode} />
      </div>
    </PlacesI18nProvider>
  );
}
