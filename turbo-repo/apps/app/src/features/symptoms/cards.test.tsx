import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import SymptomsCards, { FleetTripCount } from "./cards";

let searchParams = new URLSearchParams();
const useCounts = vi.fn();
const push = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
  useRouter: () => ({ push }),
}));

vi.mock("@/features/common/providers/client-api.provider", () => ({
  useSymptomCounts: (...args: unknown[]) => useCounts(...args),
  useSymptomsTable: vi.fn(),
}));

const dict: I18nRecord = {
  symptoms: {
    symptoms: "Síntomas",
    vehicles_on_trip: "Vehículos en viaje: {count}",
    vehicles_on_trip_unavailable: "Vehículos en viaje: conteo no disponible",
    critical_condition: "Critical",
    in_treatment: "Treatment",
    ignored: "Ignored",
  },
};

beforeEach(() => {
  searchParams = new URLSearchParams();
  push.mockReset();
  globalThis.history.replaceState(null, "", "/");
  useCounts.mockReset();
  useCounts.mockReturnValue({
    counts: {
      conditions: { codeBlack: 0, critic: 3, treatment: 2 },
      ignored: 5,
    },
    loading: false,
    error: null,
  });
});

afterEach(cleanup);

describe("SymptomsCards", () => {
  it("shows the fleet's vehicles on a trip, or that they could not be counted", () => {
    const { unmount } = render(
      <FleetTripCount count={69} unavailable={false} dict={dict} />
    );
    expect(screen.getByText("Vehículos en viaje: 69")).toBeInTheDocument();
    unmount();
    render(<FleetTripCount count={undefined} unavailable dict={dict} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Vehículos en viaje: conteo no disponible"
    );
  });

  it("uses the constellation counts with all list filters, including history dates", () => {
    searchParams = new URLSearchParams({
      asset_id: "demo-asset",
      symptom_name: "demo-symptom",
      carrier_id: "demo-carrier",
      date_from: "2026-10-01",
      date_to: "2026-10-02",
      icu_code: "4",
    });

    render(<SymptomsCards showCards dict={dict} />);

    expect(useCounts).toHaveBeenCalledWith(
      expect.objectContaining({
        asset_id: "demo-asset",
        symptom_name: "demo-symptom",
        carrier_id: "demo-carrier",
        date_range: { from: "2026-10-01", to: "2026-10-02" },
      }),
      true
    );
    expect(
      within(screen.getByRole("button", { name: /Critical/ })).getByText("03")
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("button", { name: /Treatment/ })).getByText("02")
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("button", { name: /Ignored/ })).getByText("05")
    ).toBeInTheDocument();
  });

  it.each(["required", "none", "all"])(
    "counts every operator scope when the filter is %s",
    (operator) => {
      searchParams = new URLSearchParams({ operator });
      render(<SymptomsCards showCards dict={dict} />);
      expect(useCounts).toHaveBeenCalledWith(
        expect.objectContaining({ operator: "all" }),
        true
      );
    }
  );

  it("filters the list to the cases in treatment, for every operator, when its card is clicked", () => {
    globalThis.history.replaceState(null, "", "/?asset_id=demo-asset");
    render(<SymptomsCards showCards dict={dict} />);

    fireEvent.click(screen.getByRole("button", { name: /Treatment/ }));

    expect(push).toHaveBeenCalledWith(
      "?asset_id=demo-asset&treatment=in_treatment&operator=all"
    );
    // The card sets the list's scope; the user's stored choice stays.
    expect(
      localStorage.getItem("miot.control-tower.operator-filter")
    ).toBeNull();
  });

  it("uses the treatment-state count in history and resets incompatible condition and page", () => {
    globalThis.history.replaceState(
      null,
      "",
      "/?operator=none&icu_code=3&page=7&date_from=2026-10-01&date_to=2026-10-02"
    );
    useCounts.mockReturnValue({
      counts: {
        conditions: { treatment: 1 },
        treatmentStates: { in_treatment: 3 },
      },
      loading: false,
    });
    render(<SymptomsCards showCards dict={dict} />);
    const card = screen.getByRole("button", { name: /Treatment/ });
    expect(within(card).getByText("03")).toBeInTheDocument();
    fireEvent.click(card);
    expect(push).toHaveBeenCalledWith(
      "?operator=all&date_from=2026-10-01&date_to=2026-10-02&treatment=in_treatment"
    );
  });

  it("counts the cards in the list's treatment state", () => {
    searchParams = new URLSearchParams({ treatment: "in_treatment" });
    render(<SymptomsCards showCards dict={dict} />);

    expect(useCounts).toHaveBeenCalledWith(
      expect.objectContaining({ treatment: "in_treatment" }),
      true
    );
  });

  it("disables its counts request while the tray is collapsed", () => {
    render(<SymptomsCards showCards={false} dict={dict} />);

    expect(useCounts.mock.calls[0][1]).toBe(false);
  });

  it("counts every case whatever the operator filter selects", () => {
    useCounts.mockReturnValue({
      counts: {
        conditions: { codeBlack: 9, critic: 4 },
        ignored: 1,
        vehiclesOnTrip: 69,
      },
      loading: false,
      error: null,
    });

    render(<SymptomsCards showCards dict={dict} />);

    expect(useCounts.mock.calls[0][0]).toMatchObject({ operator: "all" });
    expect(screen.getByText("09")).toBeInTheDocument();
    expect(screen.getByText("04")).toBeInTheDocument();
  });
});
