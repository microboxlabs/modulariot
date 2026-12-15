import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import es from "@/lang/es.json";
import type { CaseTreatment } from "../model/treatment-state";
import CaseHandler from "./case-handler";

const open: CaseTreatment = {
  id: "t1",
  status: "OPEN",
  opened_by: "ana.perez@example.test",
  opened_at: "2026-12-04T12:00:00Z",
  operators: ["ana.perez@example.test"],
};

const show = (props: Partial<Parameters<typeof CaseHandler>[0]>) => {
  render(
    <CaseHandler state="in_treatment" treatment={open} dict={es} {...props} />
  );
  return screen.queryByTestId("case-handler");
};

describe("CaseHandler", () => {
  it("shows who is treating the case now, by name and not by address", () => {
    expect(show({})).toHaveTextContent(/^APana\.perezTratando ahora$/);
  });

  it("says it is the user", () => {
    expect(show({ treatment: { ...open, mine: true } })).toHaveTextContent(
      "Tú"
    );
  });

  it("counts the other operators on it", () => {
    const operators = ["ana.perez@example.test", "luis@example.test"];
    expect(show({ treatment: { ...open, operators } })).toHaveTextContent(
      "ana.perez +1"
    );
  });

  it("shows who treated it once it is closed", () => {
    const closed: CaseTreatment = {
      ...open,
      status: "CLOSED",
      closed_by: "luis@example.test",
    };
    expect(show({ state: "treated", treatment: closed })).toHaveTextContent(
      "luisTratado"
    );
  });

  it("does not say a held case is being treated", () => {
    const ignored = {
      treatment_id: "h1",
      since: "2026-12-04T12:00:00Z",
      until: null,
      until_trip_end: true,
      scope: "CASE",
      by: "luis@example.test",
    };
    expect(show({ ignored })).toHaveTextContent("luisIgnorado");
  });

  it("shows the state alone without a name, and nothing untreated", () => {
    expect(show({ treatment: null })).toHaveTextContent("En tratamiento");
  });

  it("shows nothing for a case nobody has treated", () => {
    expect(show({ state: "untreated", treatment: null })).toBeNull();
  });
});
