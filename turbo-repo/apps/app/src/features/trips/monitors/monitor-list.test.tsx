import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MonitorList from "./monitor-list";

const places = ["North", "South"].map((name) => ({
  id: name,
  name,
  type: "customer",
  externalCode: name.slice(0, 1),
}));
let section = "locations";
vi.mock("next/navigation", () => ({
  useParams: () => ({ lang: "en" }),
  usePathname: () => "/en/users/settings/trips",
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams({ section }),
}));
vi.mock("@/features/i18n/tr.service", () => ({
  tr: (key: string) => key,
  trDynamic: (key: string) => key,
}));
vi.mock(
  "@/features/layout/components/secured-navbar/org-switcher/use-org-scopes",
  () => ({
    useOrgScopes: () => ({}),
  })
);
vi.mock("@/features/layout/components/section-header/section-header", () => ({
  SectionHeader: () => null,
}));
vi.mock("./monitors-api", () => ({
  useMonitors: () => ({}),
  useScopeValues: () => ({}),
  useCanEditMonitors: () => false,
  useTripsPermission: () => false,
}));
vi.mock("../locations/locations-api", () => ({
  LOCATION_WRITE: "write",
  useLocations: () => ({ data: places }),
  useGeofences: () => ({ data: [] }),
}));
vi.mock("@/features/geocoding/review-api", () => ({
  useReviewQueue: () => ({ data: places }),
}));
vi.mock("@/features/geocoding/place-location-modal", () => ({
  default: () => null,
}));
vi.mock("@/features/geocoding/geocoding-usage", () => ({
  default: () => null,
}));
vi.mock("../feeds/feeds-panel", () => ({ default: () => null }));

it("restores each section's search and matching rows after switching sections", () => {
  const page = () => (
    <MonitorList
      dict={{ tripLocations: {}, geocoding: { review: {} } }}
      rootDict={{}}
      lang="en"
    />
  );
  const { rerender } = render(page());
  const search = () => screen.getAllByRole("searchbox")[0];
  fireEvent.change(search(), { target: { value: "Nor" } });
  section = "geocodingReview";
  rerender(page());
  expect(search()).toHaveValue("");
  fireEvent.change(search(), { target: { value: "Sou" } });
  section = "locations";
  rerender(page());
  expect(search()).toHaveValue("Nor");
  expect(screen.getByText("North")).toBeInTheDocument();
  expect(screen.queryByText("South")).not.toBeInTheDocument();
  section = "geocodingReview";
  rerender(page());
  expect(search()).toHaveValue("Sou");
  expect(screen.getByText("South")).toBeInTheDocument();
  expect(screen.queryByText("North")).not.toBeInTheDocument();
});
