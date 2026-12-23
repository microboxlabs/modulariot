// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";

let activeOrg: { slug: string } | null = null;
vi.mock(
  "@/features/layout/components/secured-navbar/org-switcher/use-org-scopes",
  () => ({ useOrgScopes: () => ({ activeOrg }) })
);

import { useTowerOperators } from "./control-tower-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Operators() {
  const { data } = useTowerOperators();
  return <p>{data ? data.map((o) => o.email).join() : "none"}</p>;
}

it("reads again, without the previous list, when the organization changes", async () => {
  const fetchMock = vi.fn(async () =>
    Response.json([{ email: `op@${activeOrg?.slug}` }])
  );
  vi.stubGlobal("fetch", fetchMock);
  const tree = () => (
    <SWRConfig value={{ provider: () => cache }}>
      <Operators />
    </SWRConfig>
  );
  const cache = new Map();

  const { rerender } = render(tree());
  expect(fetchMock).not.toHaveBeenCalled();

  activeOrg = { slug: "a" };
  rerender(tree());
  await waitFor(() => expect(screen.getByText("op@a")).toBeTruthy());

  activeOrg = { slug: "b" };
  rerender(tree());
  expect(screen.getByText("none")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("op@b")).toBeTruthy());
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
