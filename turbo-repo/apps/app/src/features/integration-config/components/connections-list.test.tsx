import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { IntegrationConnection } from "../integration-config.types";
import { ConnectionsList } from "./connections-list";

const dict = en.pages.integrationConnections;

const geocoding: IntegrationConnection = {
  id: "geo",
  name: "Geocoding · ModularIoT",
  providerType: "GEOCODING",
  baseUrl: "https://api.mapbox.com",
  credentialProfileId: "cred",
  status: "ACTIVE",
  lastTestedAt: null,
  lastTestResult: true,
  templateId: null,
  metadata: {},
};

function renderList(
  canRemoveManaged: boolean,
  layout: CatalogLayout = "cards"
) {
  render(
    <ConnectionsList
      connections={[geocoding]}
      templates={[]}
      credentials={[]}
      onOpen={vi.fn()}
      onTest={vi.fn()}
      onDelete={vi.fn()}
      canRemoveManaged={canRemoveManaged}
      onFunctions={vi.fn()}
      onQueries={vi.fn()}
      testing={null}
      emptyMessage=""
      layout={layout}
      dict={dict}
      rootDict={en}
    />
  );
}

describe("ConnectionsList, a connection the platform manages", () => {
  it("lets the organization test it, but not open or change it", () => {
    renderList(false);

    expect(screen.getByText("Geocoding · ModularIoT")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Geocoding · ModularIoT" })
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: dict.menu.label }));
    expect(screen.getByText(dict.connections.test)).toBeTruthy();
    expect(screen.queryByText(dict.common.edit)).toBeNull();
    expect(screen.queryByText(dict.common.delete)).toBeNull();
  });

  it("lets a platform owner remove it", () => {
    renderList(true);

    fireEvent.click(screen.getByRole("button", { name: dict.menu.label }));
    expect(screen.getByText(dict.common.delete)).toBeTruthy();
    expect(screen.queryByText(dict.common.edit)).toBeNull();
  });
});

describe("ConnectionsList as a table", () => {
  it("is the app's table, with the same actions", () => {
    renderList(true, "list");

    expect(
      screen.getByRole("table", { name: dict.sections.connections })
    ).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: dict.list.colConnection })
    ).toBeTruthy();
    expect(screen.getByText("Geocoding · ModularIoT")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: dict.menu.label }));
    expect(screen.getByText(dict.common.delete)).toBeTruthy();
  });

  it("keeps its columns with no connections", () => {
    render(
      <ConnectionsList
        connections={[]}
        templates={[]}
        credentials={[]}
        onOpen={vi.fn()}
        onTest={vi.fn()}
        onDelete={vi.fn()}
        onFunctions={vi.fn()}
        onQueries={vi.fn()}
        testing={null}
        emptyMessage="Nothing here"
        layout="list"
        dict={dict}
        rootDict={en}
      />
    );

    expect(
      screen.getByRole("columnheader", { name: dict.list.colType })
    ).toBeTruthy();
    expect(screen.getByText("Nothing here")).toBeTruthy();
  });
});

describe("ConnectionsList as cards", () => {
  it("has the table's filters in a card over the cards", () => {
    renderList(true);

    const card = screen.getByRole("search", {
      name: dict.sections.connections,
    });
    expect(within(card).getByRole("searchbox")).toBeTruthy();
  });

  it("filters the cards from that card, and says when none match", () => {
    renderList(true);

    const card = screen.getByRole("search", {
      name: dict.sections.connections,
    });
    fireEvent.change(within(card).getByRole("searchbox"), {
      target: { value: "nothing like it" },
    });

    expect(screen.queryByText("Geocoding · ModularIoT")).toBeNull();
    expect(screen.getByText(dict.filters.noMatches)).toBeTruthy();
  });
});
