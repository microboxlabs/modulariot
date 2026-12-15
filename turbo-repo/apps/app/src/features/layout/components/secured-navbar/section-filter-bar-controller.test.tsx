import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import { SectionFilterBar } from "./section-filter-bar-controller";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/es/symptoms",
  useSearchParams: () => nav.params,
}));
vi.mock("./searchbar/parametrized-filter-bar", () => ({
  default: () => <p>filter bar</p>,
}));

describe("SectionFilterBar on the symptoms page", () => {
  it("leaves its filters to the cards' own panel", () => {
    nav.params = new URLSearchParams();
    const { queryByText } = render(
      <SectionFilterBar dict={es} symptomsHavePanel />
    );
    expect(queryByText("filter bar")).toBeNull();
  });

  it("keeps the bar over the page as it was", () => {
    nav.params = new URLSearchParams();
    const { queryByText } = render(<SectionFilterBar dict={es} />);
    expect(queryByText("filter bar")).not.toBeNull();
  });
});
