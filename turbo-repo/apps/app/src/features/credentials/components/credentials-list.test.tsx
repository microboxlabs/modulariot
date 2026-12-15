import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { CredentialListItem } from "../credential.types";
import { CredentialsList } from "./credentials-list";

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "en" }) }));

const dict = en.pages.userSettings.credentials;

const credential = {
  id: "c1",
  name: "Partner API",
  typeId: "BASIC_AUTH",
  environment: "production",
  summary: "user",
  usedBy: [],
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-02T00:00:00Z",
  updatedBy: "someone",
  config: {},
} as unknown as CredentialListItem;

function renderList(credentials: CredentialListItem[], onOpen = vi.fn()) {
  render(
    <CredentialsList
      credentials={credentials}
      onOpen={onOpen}
      onDelete={vi.fn()}
      emptyMessage="Nothing here"
      layout="list"
      dict={dict}
      rootDict={en}
    />
  );
}

describe("CredentialsList as a table", () => {
  it("is the app's table; a credential's name opens it", () => {
    const onOpen = vi.fn();
    renderList([credential], onOpen);

    expect(screen.getByRole("table", { name: dict.title })).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: dict.list.colUsedBy })
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Partner API" }));
    expect(onOpen).toHaveBeenCalledWith(credential);
  });

  it("keeps its columns with no credentials", () => {
    renderList([]);

    expect(
      screen.getByRole("columnheader", { name: dict.list.colType })
    ).toBeTruthy();
    expect(screen.getByText("Nothing here")).toBeTruthy();
  });
});
