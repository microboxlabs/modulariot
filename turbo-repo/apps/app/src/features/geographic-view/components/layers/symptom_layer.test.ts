import { describe, expect, it } from "vitest";
import { SymptomLayer } from "./symptom_layer";

type Marcador = { id: string };
type Capa = { props: { getColor: (d: Marcador) => number[] } };

function alfaDe(enfocado: string | string[] | null, id: string): number {
  const capa = new SymptomLayer({ id: "s", data: [], enfocado });
  const [marcador] = capa.renderLayers() as unknown as Capa[];
  return marcador.props.getColor({ id })[3];
}

describe("SymptomLayer focus", () => {
  it("dims nothing without a focus", () => {
    expect(alfaDe(null, "a")).toBe(255);
  });

  it("dims every marker but the focused one", () => {
    expect(alfaDe("a", "a")).toBe(255);
    expect(alfaDe("a", "b")).toBe(45);
  });

  it("keeps the markers of a focused lapse and dims the rest", () => {
    expect(alfaDe(["a", "c"], "c")).toBe(255);
    expect(alfaDe(["a", "c"], "b")).toBe(45);
    expect(alfaDe([], "a")).toBe(45);
  });
});
