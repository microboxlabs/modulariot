import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";

const sheet = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./sheet-api", () => ({ useTripSheet: () => sheet.value }));
vi.mock("../board/use-board-events", () => ({ useBoardEvents: () => true }));
vi.mock("./sheet-head", () => ({ SheetHead: () => null }));
vi.mock("./milestone-checklist", () => ({ MilestoneModal: () => null }));
vi.mock("./checks", () => ({ ServiceValidations: () => null }));
vi.mock("./sheet-tiles", () => ({
  Drivers: () => null,
  Progress: () => null,
  Tile: () => null,
  TripInfo: () => null,
}));
vi.mock("./sheet-tables", () => ({ SheetTables: () => null }));
vi.mock("./trip-media-section", () => ({ TripMediaSection: () => null }));
vi.mock("./trip-symptoms", () => ({ TripSymptoms: () => null }));

import TripSheet from "./trip-sheet";

const show = () =>
  render(
    <TripSheet
      tripId="62920df5-094f-4ec5"
      lang="es"
      d={es.pages.tripsBoard}
      general={es}
    />
  );

describe("TripSheet breadcrumb", () => {
  beforeEach(() => {
    sheet.value = {};
  });

  it("leads back to the board the trip is on and shows its code", () => {
    sheet.value = {
      data: { card: { lane: "in_transit", codes: ["SCL-ANF-001"] } },
    };
    show();
    expect(screen.getByRole("link", { name: "Viajes" })).toHaveAttribute(
      "href",
      "/es/trips/planning"
    );
    expect(screen.getByRole("link", { name: "Despachos" })).toHaveAttribute(
      "href",
      "/es/trips/dispatch"
    );
    expect(screen.getByText("SCL-ANF-001")).toBeInTheDocument();
    expect(screen.getByText("En vivo")).toBeInTheDocument();
  });

  it("still leads back when the trip could not be loaded", () => {
    sheet.value = { error: new Error("boom") };
    show();
    expect(screen.getByRole("link", { name: "Viajes" })).toBeInTheDocument();
    expect(screen.queryByText("62920df5-094f-4ec5")).toBeNull();
  });
});
