import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  useMapPositions,
  useMapPositionsResume,
} from "@/features/common/providers/client-api.provider";
import type { MapPosition } from "../types/map";
import { GeographicProfileProvider } from "../profiles/geographic-profile-context";
import { useGeographicProfile } from "../profiles/geographic-profile-context";
import ClientMapStarter from "./client-map-starter";

vi.mock("@/features/common/providers/client-api.provider", () => ({
  useMapPositions: vi.fn(),
  useMapPositionsResume: vi.fn(),
}));

// the signed-in user's permissions; the places editor needs "Editor de lugares"
const permisos = vi.hoisted(() => ({ lista: ["places:write"] }));
vi.mock("@/features/settings-admin/team/team-api", () => ({
  useMyAccess: () => ({
    access: undefined,
    accessError: undefined,
    can: (p: string) => permisos.lista.includes(p),
  }),
}));

vi.mock("./map-visualization", () => ({
  default: ({ mapPositions }: { mapPositions: MapPosition[] }) => (
    <div>map with {mapPositions.length} trucks</div>
  ),
}));

const useMapPositionsMock = vi.mocked(useMapPositions);
const useMapPositionsResumeMock = vi.mocked(useMapPositionsResume);

function Harness() {
  const { setActiveView } = useGeographicProfile();
  return (
    <div>
      <button type="button" onClick={() => setActiveView("places")}>
        open-places
      </button>
      <button type="button" onClick={() => setActiveView(null)}>
        open-map
      </button>
      <ClientMapStarter dict={{} as I18nRecord} />
    </div>
  );
}

function mockTrucks(positions: MapPosition[], isLoading = false) {
  useMapPositionsMock.mockReturnValue({
    positions,
    isLoading,
    isError: false,
    error: undefined,
    count: positions.length,
    mutate: vi.fn(),
  });
}

describe("ClientMapStarter", () => {
  beforeEach(() => {
    mockTrucks([{ assetid: "MIOT-1" } as MapPosition]);
    useMapPositionsResumeMock.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      error: undefined,
      mutate: vi.fn(),
    });
  });

  function renderMap() {
    const map = () => (
      <GeographicProfileProvider>
        <Harness />
      </GeographicProfileProvider>
    );
    const { rerender } = render(map());
    return () => rerender(map());
  }

  it("keeps the trucks on the map when Places opens and closes", () => {
    renderMap();
    expect(screen.getByText("map with 1 trucks")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "open-places" }));
    expect(screen.getByText("map with 1 trucks")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "open-map" }));
    expect(screen.getByText("map with 1 trucks")).toBeInTheDocument();
  });

  it("opens Places while the trucks are still loading, and adds them there", () => {
    mockTrucks([], true);
    const update = renderMap();
    expect(screen.queryByText(/^map with/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "open-places" }));
    expect(screen.getByText("map with 0 trucks")).toBeInTheDocument();

    mockTrucks([{ assetid: "MIOT-1" } as MapPosition]);
    update();
    expect(screen.getByText("map with 1 trucks")).toBeInTheDocument();
  });
});
