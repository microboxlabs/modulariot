import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { confirmMilestone, type PendingMilestone } from "./milestones-api";
import PendingPanel from "./pending-panel";

const pending: PendingMilestone = {
  milestone: {
    tripId: "11111111-1111-1111-1111-111111111111",
    milestone: "departure",
    status: "pending",
    source: "timer",
    proposedAt: "2026-10-25T08:32:00Z",
    evidence: {},
    confirmedAt: null,
    confirmedBy: null,
    channel: null,
  },
  serviceCode: "SAMPLE-001",
  origin: null,
  destination: null,
  plannedStart: null,
};

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "en" }) }));
vi.mock("@/features/i18n/tr.service", () => ({ tr: (key: string) => key }));
vi.mock("../monitors/monitors-api", () => ({
  useTripsPermission: () => true,
}));
vi.mock("./milestones-api", () => ({
  confirmMilestone: vi.fn(),
  MILESTONE_CONFIRM: "trips:milestone.confirm",
  usePendingMilestones: () => ({ data: [pending], isLoading: false }),
}));

describe("pending trip milestones", () => {
  it("keeps both actions disabled when a filter hides and restores a saving row", async () => {
    let finish!: () => void;
    vi.mocked(confirmMilestone).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );
    render(<PendingPanel d={{}} rootDict={{}} lang="en" />);
    fireEvent.click(screen.getByText("confirm"));
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "missing" } });
    expect(screen.queryByText("confirm")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByText("confirm").closest("button")).toBeDisabled();
    expect(screen.getByText("reject").closest("button")).toBeDisabled();
    finish();
    await waitFor(() =>
      expect(screen.getByText("confirm").closest("button")).toBeEnabled()
    );
  });

  it("shows a fallback label for a source without a translation", () => {
    render(<PendingPanel d={{}} rootDict={{}} lang="en" />);
    expect(screen.getByText("SAMPLE-001")).toBeInTheDocument();
    expect(screen.getByText("sources.other")).toBeInTheDocument();
    expect(screen.queryByText("sources.timer")).not.toBeInTheDocument();
  });
});
