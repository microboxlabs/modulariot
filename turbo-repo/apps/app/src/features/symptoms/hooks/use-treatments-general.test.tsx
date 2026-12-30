import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { useTreatmentsGeneral } from "./use-treatments-general";

const wrapper = ({ children }: Readonly<{ children: ReactNode }>) => (
  <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
    {children}
  </SWRConfig>
);

afterEach(() => vi.unstubAllGlobals());

it.each([
  [404, true],
  [502, false],
  [503, false],
])("answers HTTP %i with notFound %s", async (status, notFound) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ error: "x" }, { status }))
  );
  const { result } = renderHook(() => useTreatmentsGeneral("-7"), { wrapper });

  await waitFor(() => expect(result.current.error).not.toBeNull());
  expect(result.current.notFound).toBe(notFound);
});
