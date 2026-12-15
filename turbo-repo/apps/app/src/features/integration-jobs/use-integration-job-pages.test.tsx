import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AsyncJob } from "./integration-job.types";
import { JOBS_PAGE_SIZE, useIntegrationJobPages } from "./use-integration-jobs";

const fetchJobs = vi.hoisted(() => vi.fn());
vi.mock("./integration-jobs-data-service", () => ({
  fetchJobs,
  fetchJob: vi.fn(),
  fetchJobsCount: vi.fn(),
  fetchJobsOverview: vi.fn(),
  fetchNotificationRules: vi.fn(),
  retryJob: vi.fn(),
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
});
