import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { RuleSummary } from "./conversations-types";

const api = vi.hoisted(() => ({
  useConversationRules: vi.fn(),
  useEventCatalog: vi.fn(),
}));
vi.mock("./conversations-api", () => api);
vi.mock("./use-symptom-names", () => ({ useSymptomNames: () => () => null }));

import RulesTab from "./rules-tab";

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "es" }) }));
const d = es.pages.userSettings.communications;
const root = es as unknown as I18nRecord;

const PANIC: RuleSummary = {
  id: "r1",
  key: "panic",
  name: "Botón de pánico",
  state: "ACTIVE",
  currentVersion: "0.2.0",
  hasDraft: true,
  trigger: { event: "symptom.case.opened", when: null },
  stepsCount: 2,
  channels: ["whatsapp", "email"],
};

const CLOSED: RuleSummary = {
  id: "r2",
  key: "closed",
  name: "Cierre de caso",
  state: "OFF",
  currentVersion: null,
  hasDraft: false,
  trigger: { event: "symptom.case.closed", when: null },
  stepsCount: 1,
  channels: ["email"],
};

describe("RulesTab", () => {
  beforeEach(() => {
    api.useConversationRules.mockReturnValue({ data: [PANIC, CLOSED] });
    api.useEventCatalog.mockReturnValue({ data: [] });
  });

  it("filters the cards from a card of the table's filters", () => {
    render(<RulesTab lang="es" layout="cards" d={d} rootDict={root} />);
    const filters = screen.getByRole("search", { name: d.tabRules });
    fireEvent.change(within(filters).getAllByRole("searchbox")[0], {
      target: { value: "pánico" },
    });
    expect(screen.getByText("Botón de pánico")).toBeTruthy();
    expect(screen.queryByText("Cierre de caso")).toBeNull();
  });

  it("filters cards by the visible event label", () => {
    render(<RulesTab lang="es" layout="cards" d={d} rootDict={root} />);
    const filters = screen.getByRole("search", { name: d.tabRules });
    fireEvent.change(
      within(filters).getByRole("searchbox", { name: /cuándo/i }),
      { target: { value: "Condición abierta" } }
    );
    expect(screen.getByText("Botón de pánico")).toBeInTheDocument();
    expect(screen.queryByText("Cierre de caso")).not.toBeInTheDocument();
  });

  it("says so when no rule passes", () => {
    render(<RulesTab lang="es" layout="cards" d={d} rootDict={root} />);
    const filters = screen.getByRole("search", { name: d.tabRules });
    fireEvent.change(within(filters).getAllByRole("searchbox")[0], {
      target: { value: "no existe" },
    });
    expect(screen.getByText("Ninguna regla coincide.")).toBeTruthy();
  });

  it("lists the rules as table rows that link to each rule", () => {
    render(<RulesTab lang="es" layout="list" d={d} rootDict={root} />);
    const row = screen
      .getByRole("link", { name: "Botón de pánico" })
      .closest("tr") as HTMLElement;
    expect(
      screen.getByRole("link", { name: "Botón de pánico" }).getAttribute("href")
    ).toBe("/es/users/settings/communications/rules/r1");
    expect(within(row).getByText("2 pasos")).toBeTruthy();
    expect(within(row).getByText("Activa")).toBeTruthy();
    expect(within(row).getByText("borrador")).toBeTruthy();
    expect(within(row).getByText("v0.2.0")).toBeTruthy();
    expect(screen.getByText("Sin publicar")).toBeTruthy();
  });

  it("lays a card out like a symptom card: event under the name, tags, version at the foot", () => {
    render(<RulesTab lang="es" layout="cards" d={d} rootDict={root} />);
    const card = screen
      .getByText("Botón de pánico")
      .closest("a") as HTMLElement;
    expect(card.getAttribute("href")).toBe(
      "/es/users/settings/communications/rules/r1"
    );
    expect(within(card).getByText("Síntomas · Condición abierta")).toBeTruthy();
    expect(within(card).getByText("Activa")).toBeTruthy();
    expect(within(card).getByText("2 pasos")).toBeTruthy();
    expect(within(card).getAllByText("WhatsApp").length).toBeGreaterThan(0);
    expect(within(card).getByText("v0.2.0")).toBeTruthy();
    expect(within(card).getByText("borrador")).toBeTruthy();
  });
});
