import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Layer } from "@deck.gl/core";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { MapPosition } from "../types/map";
import MapVisualizationTrip, {
  casoDePaso,
  posicionesEnVentana,
  pulsesInStep,
  senalesDeViaje,
  velocidadAlEmpezar,
} from "./map-visualization-trip";
import type { ConditionsAgg } from "@/features/symptoms/types/timeline";

const mapState = vi.hoisted(() => ({
  layers: [] as Layer[],
  flyTo: vi.fn(),
  fitBounds: vi.fn(),
}));
const useGeofences = vi.hoisted(() => vi.fn(() => ({ geofence_data: null })));

// lo pesado (mapa, barra, panel, datos) queda fuera: se prueba el marco
const signalNow = vi.hoisted(() => ({ value: null as unknown }));
beforeEach(() => {
  signalNow.value = null;
  mapState.flyTo.mockClear();
  mapState.fitBounds.mockClear();
});
vi.mock("@/features/map-visualization/map-visualization", () => ({
  default: ({
    children,
    rounded,
    layers = [],
    mapRef,
  }: {
    children?: ReactNode;
    rounded?: boolean | "left";
    layers?: Layer[];
    mapRef: { current: object | null };
  }) => {
    mapState.layers = layers;
    mapRef.current = {
      flyTo: mapState.flyTo,
      fitBounds: mapState.fitBounds,
      easeTo: vi.fn(),
    };
    return (
      <div data-testid="mapa" data-rounded={String(rounded)}>
        {children}
      </div>
    );
  },
}));
vi.mock("../hooks/use-asset-signal", () => ({
  useAssetSignal: () => signalNow.value,
}));
vi.mock("@/features/common/providers/client-api.provider", () => ({
  useGeofences,
}));
vi.mock("../hooks/use-timelapse", () => ({
  useTimelapse: () => ({ timelapse: null }),
}));
// la barra expone el modo de geocercas como botones para poder cambiarlo
vi.mock("./tool-bar/tool-bar", () => ({
  default: ({
    geofences_mode,
  }: {
    geofences_mode?: {
      geofencesMode: string;
      setGeofencesMode: (m: "all" | "trip" | "none") => void;
      modes?: readonly ("all" | "trip" | "none")[];
    };
  }) => (
    <div data-testid="modo-geocercas" data-modo={geofences_mode?.geofencesMode}>
      {(geofences_mode?.modes ?? (["all", "trip", "none"] as const)).map(
        (m) => (
          <button
            key={m}
            type="button"
            onClick={() => geofences_mode?.setGeofencesMode(m)}
          >
            {`modo-${m}`}
          </button>
        )
      )}
    </div>
  ),
}));
vi.mock("./places-overlay/places-floating-overlay", () => ({
  default: ({ externas }: { externas?: { titulo: string } }) =>
    externas ? <span data-testid="externas">{externas.titulo}</span> : null,
}));
// ver Lugares (places:view) se apaga por test; editar, siempre
const permisoVer = vi.hoisted(() => ({ activo: true }));
vi.mock("../profiles/places-permission", () => ({
  usePermisoEditorLugares: () => true,
  usePermisoVerLugares: () => permisoVer.activo,
}));
vi.mock("@/features/places", async () => ({
  ...(await vi.importActual<object>("@/features/places/panel")),
  PlaceBadgeTooltip: () => null,
  PlacesEditorOverlays: () => null,
  PlacesMapLayers: () => <span data-testid="capas-lugares" />,
  hayBorrador: () => false,
  usePlacesEnMapa: () => ({
    // sin cambios sin guardar: salir de Lugares sigue de inmediato
    ws: { tooltipBadge: null, pedirSalir: (seguir: () => void) => seguir() },
    capasNombres: [],
    propsMapa: {},
  }),
}));

const dict = {
  geographic_view: {
    no_data_found: "Sin datos",
    notch: { label: "Map views", places: "Lugares de interés" },
    trip_geofences: { title: "Geocercas del viaje" },
    layers: {
      title: "Capas",
      vehiculos: "Vehículos",
      geocercas: "Geocercas",
      trayectos: "Trayectos",
    },
  },
} as unknown as I18nRecord;

const historic = vi.hoisted(() => ({ calls: [] as string[][] }));
vi.mock("@/features/signal-history/hooks/use-historic-pulse", () => ({
  useHistoricPulse: (placa: string, desde: string, hasta: string) => {
    historic.calls.push([placa, desde, hasta]);
    return {
      positions: placa
        ? [
            {
              longitude: -70,
              latitude: -33,
              speed: 10,
              timestamp: "2026-12-27T10:00:00Z",
              tripid: "",
              distance: 0,
            },
            {
              longitude: -70.01,
              latitude: -33,
              speed: 20,
              timestamp: "2026-12-27T10:01:00Z",
              tripid: "",
              distance: 900,
            },
          ]
        : [],
      isLoading: false,
      error: null,
    };
  },
}));
vi.mock("./historic/use-casos-del-rango", () => ({
  useCasosDelRango: () => ({ casos: [] }),
}));
vi.mock("./historic/use-umbral-sin-senal", () => ({
  useUmbralSinSenal: () => 300000,
}));
const timeline = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("./historic/historic-timeline", () => ({
  default: (props: unknown) => {
    timeline.props = props;
    return <div data-testid="linea-de-tiempo" />;
  },
}));

const posiciones = [
  {
    longitude: -70,
    latitude: -33,
    timestamp: "2026-12-27T10:00:00Z",
    speed: 10,
    assetid: "AB12",
    heading: 0,
  },
  {
    longitude: -70.01,
    latitude: -33,
    timestamp: "2026-12-27T10:01:00Z",
    speed: 20,
    assetid: "AB12",
    heading: 0,
  },
] as unknown as MapPosition[];

describe("Historic on the trip map", () => {
  it("shows the timeline from the start, with the trip's own signals", () => {
    const ver = {
      ...dict,
      geographic_view: {
        ...(dict.geographic_view as object),
        notch: {
          label: "Map views",
          places: "Lugares de interés",
          historic: "Histórico",
        },
      },
    } as unknown as I18nRecord;
    render(
      <MapVisualizationTrip
        tripId="t1"
        positions={posiciones}
        isLoading={false}
        error={null}
        filteredLocationData={null}
        dict={ver}
        selectedTreatmentIndex={null}
        licensePlate="AB12"
      />
    );
    // the trip's own signals: the plate's historic is not asked for
    expect(historic.calls.every(([placa]) => placa === "")).toBe(true);
    expect(screen.getByTestId("linea-de-tiempo")).toBeInTheDocument();
  });

  it("narrows the timeline to the pinned step", () => {
    const ver = {
      ...dict,
      geographic_view: {
        ...(dict.geographic_view as object),
        notch: { label: "Map views", places: "Lugares", historic: "Histórico" },
      },
      symptoms: { pulses_selected: "Pulsos" },
    } as unknown as I18nRecord;
    const paso = {
      start: "2026-12-27T10:00:00Z",
      end: "2026-12-27T10:20:00Z",
      icu_code: "2",
      symptom_id: 4,
      symptom_description: "Detenido",
      icu_condition: "warning",
      treatments: [],
    } as unknown as ConditionsAgg;
    render(
      <MapVisualizationTrip
        tripId="t1"
        positions={posiciones}
        isLoading={false}
        error={null}
        filteredLocationData={null}
        dict={ver}
        selectedTreatmentIndex={null}
        licensePlate="AB12"
        pinnedStep={paso}
      />
    );
    expect(screen.queryByRole("button", { name: "Histórico" })).toBeNull();
    expect(
      (timeline.props as { ventanaForzada: unknown }).ventanaForzada
    ).toEqual({
      desde: Date.parse(paso.start),
      hasta: Date.parse(paso.end),
    });
  });
});

describe("casoDePaso", () => {
  const paso = {
    start: "2026-12-27T20:39:00Z",
    end: "2026-12-27T21:18:00Z",
    icu_code: "3",
    symptom_id: 7,
    symptom_description: "Conducción continua",
    icu_condition: "critical",
    treatments: [],
  } as unknown as ConditionsAgg;

  it("turns a timeline step into a case with its level and stretch", () => {
    const caso = casoDePaso(paso);
    expect(caso?.nivel).toBe(3);
    expect(caso?.desde).toBe(Date.parse(paso.start));
    expect(caso?.hasta).toBe(Date.parse(paso.end));
    expect(caso?.abierto).toBe(false);
  });

  it("leaves a step without an end open", () => {
    expect(casoDePaso({ ...paso, end: "" })?.abierto).toBe(true);
  });

  it("is nothing without a step", () => {
    expect(casoDePaso(null)).toBeNull();
  });
});

describe("senalesDeViaje", () => {
  it("orders the trip's positions and measures each leg", () => {
    const senales = senalesDeViaje([posiciones[1]!, posiciones[0]!]);
    expect(senales.map((s) => s.timestamp)).toEqual([
      "2026-12-27T10:00:00Z",
      "2026-12-27T10:01:00Z",
    ]);
    expect(senales[0]?.distance).toBe(0);
    expect(senales[1]?.distance).toBeGreaterThan(900);
  });
});

describe("pulsesInStep", () => {
  it("takes the positions inside the step's time", () => {
    const caso = casoDePaso({
      start: "2026-12-27T10:00:30Z",
      end: "2026-12-27T10:05:00Z",
      icu_code: "2",
      treatments: [],
    } as unknown as ConditionsAgg)!;
    expect(pulsesInStep(posiciones, caso)).toEqual([1]);
    expect(pulsesInStep(null, caso)).toEqual([]);
  });

  it("takes a symptom's speed from the first signal since it started", () => {
    const senales = [
      { timestamp: "2026-12-01T10:00:00Z", speed: 10 },
      { timestamp: "2026-12-01T10:05:00Z", speed: 42.4 },
    ] as unknown as HistoricSignal[];
    expect(
      velocidadAlEmpezar(senales, Date.parse("2026-12-01T10:01:00Z"))
    ).toBe(42);
    expect(
      velocidadAlEmpezar(senales, Date.parse("2026-12-01T11:00:00Z"))
    ).toBeNull();
  });
});

describe("posicionesEnVentana", () => {
  it("keeps only the pulses inside the timeline's window", () => {
    const ps = [
      { timestamp: "2026-12-27T10:00:00Z" },
      { timestamp: "2026-12-27T10:10:00Z" },
      { timestamp: "2026-12-27T10:20:00Z" },
    ] as MapPosition[];
    expect(
      posicionesEnVentana(
        ps,
        Date.parse("2026-12-27T10:05:00Z"),
        Date.parse("2026-12-27T10:20:00Z")
      ).map((p) => p.timestamp)
    ).toEqual(["2026-12-27T10:10:00Z", "2026-12-27T10:20:00Z"]);
    expect(posicionesEnVentana(ps, null, null)).toHaveLength(3);
  });
});
