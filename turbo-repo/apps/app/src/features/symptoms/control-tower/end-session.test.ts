import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));

import { endControlTowerSession } from "./end-session";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("MIOT_STREAMHUB_API_URL", "https://gps.test/");
  vi.stubEnv("MIOT_MODULITH_URL", "https://modulith.test");
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("ends the session with the user's token where the operators are kept", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  await endControlTowerSession("t0k");
  expect(fetchMock).toHaveBeenCalledWith(
    "https://gps.test/api/v1/me/control-tower/session",
    expect.objectContaining({
      method: "DELETE",
      headers: { Authorization: "Bearer t0k" },
    })
  );

  vi.stubEnv("MIOT_STREAMHUB_API_URL", "");
  await endControlTowerSession("t0k");
  expect(fetchMock.mock.lastCall?.[0]).toBe(
    "https://modulith.test/api/v1/me/control-tower/session"
  );
});

it("lets the sign-out go on when the modulith fails", async () => {
  fetchMock.mockRejectedValueOnce(new Error("down"));
  await expect(endControlTowerSession("t0k")).resolves.toBeUndefined();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
  await expect(endControlTowerSession("t0k")).resolves.toBeUndefined();
});
