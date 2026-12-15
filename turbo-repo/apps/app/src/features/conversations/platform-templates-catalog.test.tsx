import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { ConversationTemplate } from "./conversations-types";

const api = vi.hoisted(() => ({
  useConversationTemplates: vi.fn(),
  useMetaTemplates: vi.fn(),
}));
vi.mock("./conversations-api", () => api);

import MessageTemplatesPanel from "./platform-templates-catalog";

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "es" }) }));
const d = es.pages.userSettings.communications;
const root = es as unknown as I18nRecord;

const CHECK: ConversationTemplate = {
  id: "t1",
  key: "panic-check",
  name: "Pánico · conductor",
  baseText: "Hola {{nombre}}, ¿estás bien?",
  whatsapp: { metaName: "miot_panic_check_v1", language: "es_CL", params: [] },
  email: null,
  version: "0.2.1",
  usedBy: [
    {
      id: "r1",
      key: "panic",
      name: "Pánico",
      state: "ACTIVE",
      tenantCode: "org-a",
    },
  ],
};

const TOWER: ConversationTemplate = {
  id: "t2",
  key: "panic-tower",
  name: "Pánico · torre",
  baseText: "Sin respuesta",
  whatsapp: null,
  email: { subject: "Pánico", body: "Sin respuesta" },
  version: "0.1.0",
  usedBy: [],
};

describe("MessageTemplatesPanel", () => {
  beforeEach(() => {
    api.useConversationTemplates.mockReturnValue({ data: [CHECK, TOWER] });
  });

  it("names whose each template is, and every one opens its page", () => {
    api.useConversationTemplates.mockReturnValue({
      data: [CHECK, { ...TOWER, owner: "organization" }],
    });
    const { container } = render(
      <MessageTemplatesPanel layout="list" lang="es" d={d} rootDict={root} />
    );
    expect(container.querySelectorAll("a")).toHaveLength(2);
    expect(screen.getByText("panic-check · De la plataforma")).toBeTruthy();
    expect(screen.getByText("panic-tower · De la organización")).toBeTruthy();
  });

  it("shows each template as a card that opens it in Comunicaciones", () => {
    render(
      <MessageTemplatesPanel layout="cards" lang="es" d={d} rootDict={root} />
    );
    const card = screen
      .getByText("Pánico · conductor")
      .closest("a") as HTMLElement;
    expect(card.getAttribute("href")).toBe(
      "/es/users/settings/communications/templates/panic-check"
    );
    expect(within(card).getByText("panic-check")).toBeTruthy();
    expect(within(card).getByText("Usada por 1")).toBeTruthy();
    expect(within(card).getByText("v0.2.1")).toBeTruthy();
  });

  it("lists the templates as a table", () => {
    render(
      <MessageTemplatesPanel layout="list" lang="es" d={d} rootDict={root} />
    );
    const row = screen
      .getByRole("link", { name: "Pánico · torre" })
      .closest("tr") as HTMLElement;
    expect(within(row).getByText("v0.1.0")).toBeTruthy();
  });

  it("filters the cards from a card of the table's filters", () => {
    render(
      <MessageTemplatesPanel layout="cards" lang="es" d={d} rootDict={root} />
    );
    const filters = screen.getByRole("search", { name: d.templatesTitle });
    fireEvent.change(within(filters).getAllByRole("searchbox")[0], {
      target: { value: "torre" },
    });
    expect(screen.queryByText("Pánico · conductor")).toBeNull();
    expect(screen.getByText("Pánico · torre")).toBeTruthy();
  });
});
