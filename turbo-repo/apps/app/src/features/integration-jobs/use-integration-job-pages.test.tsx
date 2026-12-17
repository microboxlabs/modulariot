import { act, renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AsyncJob } from "./integration-job.types";
import { JOBS_PAGE_SIZE, useIntegrationJobPages, useRevalidateJobs, useRetryJob } from "./use-integration-jobs";

const { fetchJobs, retryJob } = vi.hoisted(() => ({ fetchJobs: vi.fn(), retryJob: vi.fn() }));
vi.mock("./integration-jobs-data-service", () => ({
  fetchJobs,
  fetchJob: vi.fn(),
  fetchJobsCount: vi.fn(),
  fetchJobsOverview: vi.fn(),
  fetchNotificationRules: vi.fn(),
  retryJob,
  upsertNotificationRule: vi.fn(),
  deleteNotificationRule: vi.fn(),
}));

const job = (id: string) => ({ id }) as AsyncJob;
const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

describe("useIntegrationJobPages", () => {
  it("asks for the first page at offset 0 and lists its jobs", async () => {
    fetchJobs.mockResolvedValue([job("a"), job("b")]);
    const { result } = renderHook(
      () => useIntegrationJobPages("mintral", {}, 2),
      { wrapper }
    );
    await waitFor(() => expect(result.current.jobs).toHaveLength(2));
    expect(fetchJobs).toHaveBeenCalledWith("mintral", {
      limit: JOBS_PAGE_SIZE,
      offset: 0,
    });
  });

  it("asks for the next page at the next offset", async () => {
    const full = Array.from({ length: JOBS_PAGE_SIZE }, (_, i) => job(`j${i}`));
    fetchJobs.mockResolvedValueOnce(full).mockResolvedValue([job("last")]);
    const { result } = renderHook(
      () => useIntegrationJobPages("mintral", {}, JOBS_PAGE_SIZE + 1),
      { wrapper }
    );
    await waitFor(() =>
      expect(result.current.jobs).toHaveLength(JOBS_PAGE_SIZE)
    );
    result.current.loadMore();
    await waitFor(() =>
      expect(result.current.jobs).toHaveLength(JOBS_PAGE_SIZE + 1)
    );
    expect(fetchJobs).toHaveBeenLastCalledWith("mintral", {
      limit: JOBS_PAGE_SIZE,
      offset: JOBS_PAGE_SIZE,
    });
  });

  it("stops after a short page even when the count is stale", async () => {
    fetchJobs.mockResolvedValue([job("a")]);
    const { result } = renderHook(
      () => useIntegrationJobPages("mintral", {}, 3),
      { wrapper }
    );
    await waitFor(() => expect(result.current.jobs).toHaveLength(1));
    await act(async () => result.current.loadMore());
    expect(result.current.loadingMore).toBe(false);
  });

  it("refreshes the list after a retry without live events", async () => {
    const pending = { ...job("a"), state: "PENDING" };
    retryJob.mockResolvedValue(pending);
    fetchJobs.mockResolvedValueOnce([{ ...job("a"), state: "FAILED" }]).mockResolvedValue([pending]);
    const { result } = renderHook(() => ({
      ...useIntegrationJobPages("mintral", {}, 1),
      ...useRetryJob("mintral"),
    }), { wrapper });
    await waitFor(() => expect(result.current.jobs[0]?.state).toBe("FAILED"));
    await act(async () => { await result.current.retry("a"); });
    await waitFor(() => expect(result.current.jobs[0]?.state).toBe("PENDING"));
  });

  it("retries the missing page on refresh and skips cached history", async () => {
    const full = Array.from({ length: JOBS_PAGE_SIZE }, (_, i) => job(`j${i}`));
    fetchJobs.mockReset().mockResolvedValueOnce(full)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([full.at(-1), job("last")])
      .mockResolvedValue(full);
    const { result } = renderHook(() => ({
      ...useIntegrationJobPages("mintral", {}, null),
      refresh: useRevalidateJobs("mintral"),
    }), { wrapper });
    await waitFor(() => expect(result.current.jobs).toHaveLength(JOBS_PAGE_SIZE));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.loadingMore).toBe(false);
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.jobs).toHaveLength(JOBS_PAGE_SIZE + 1));
    await act(async () => result.current.refresh());
    expect(fetchJobs.mock.calls.map(([, filters]) => filters.offset)).toEqual([0, 50, 0, 50, 0]);
  });
});
