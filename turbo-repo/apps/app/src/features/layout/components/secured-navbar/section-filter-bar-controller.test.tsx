import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import { SectionFilterBar } from "./section-filter-bar-controller";

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  path: "/es/symptoms",
  soloCliente: undefined as boolean | undefined,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => nav.params,
}));
vi.mock("./searchbar/parametrized-filter-bar", () => ({
  default: (props: { soloCliente?: boolean }) => {
    nav.soloCliente = props.soloCliente;
    return <p>filter bar</p>;
  },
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

describe("SectionFilterBar and the server round trip", () => {
  it("writes the map's filters only in the browser", () => {
    nav.path = "/es/geographic-view";
    nav.soloCliente = undefined;
    render(<SectionFilterBar dict={es} />);
    expect(nav.soloCliente).toBe(true);
  });

  it.each(["/es/symptoms", "/es/shipping"])(
    "leaves %s going through the router as before",
    (path) => {
      nav.path = path;
      nav.soloCliente = undefined;
      render(<SectionFilterBar dict={es} />);
      expect(nav.soloCliente).toBe(false);
    }
  );
});
