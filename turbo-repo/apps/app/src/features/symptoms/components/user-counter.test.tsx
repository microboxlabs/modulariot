// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TowerOperator } from "../control-tower/control-tower-api";

const operatorsMock = vi.fn();
vi.mock("../control-tower/control-tower-api", () => ({
  useTowerOperators: () => operatorsMock(),
}));
vi.mock("./condition-icon", () => ({
  default: ({ condition }: { condition: string }) => <i>{condition}</i>,
}));

import UserStateCounter, {
  elapsed,
  initials,
  stateSince,
} from "./user-counter";

const operator = (patch: Partial<TowerOperator>): TowerOperator => ({
  email: "ana.perez@x.cl",
  name: "Ana Pérez",
  state: "FREE",
  lastSeenAt: "2026-12-16T11:59:00Z",
  level: null,
  tripId: null,
  startedAt: "2026-12-16T11:00:00Z",
  endedAt: "2026-12-16T11:05:00Z",
  ...patch,
});

describe("elapsed", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  it("reads hours and minutes, or minutes and seconds", () => {
    expect(elapsed("2026-12-16T10:55:00Z", now)).toBe("1h 5m");
    expect(elapsed("2026-12-16T11:56:40Z", now)).toBe("3m 20s");
    expect(elapsed("2026-12-16T12:00:00Z", now)).toBe("0s");
  });
});

describe("initials", () => {
  it("come from the name, else from the email", () => {
    expect(initials(operator({}))).toBe("AP");
    expect(initials(operator({ name: null }))).toBe("AP");
    expect(initials(operator({ name: " ", email: "ops@x.cl" }))).toBe("O");
  });
});

describe("stateSince", () => {
  it("depends on the state", () => {
    expect(stateSince(operator({ state: "TREATING" }))).toBe(
      "2026-12-16T11:00:00Z"
    );
    expect(stateSince(operator({ state: "INACTIVE" }))).toBe(
      "2026-12-16T11:05:00Z"
    );
    expect(stateSince(operator({ state: "OFFLINE" }))).toBe(
      "2026-12-16T11:59:00Z"
    );
    expect(
      stateSince(operator({ state: "OFFLINE", lastSeenAt: null }))
    ).toBeNull();
  });
});

describe("UserStateCounter", () => {
  beforeEach(() => operatorsMock.mockReset());
  afterEach(cleanup);

  it("lists the operators by state, with the case being treated", () => {
    operatorsMock.mockReturnValue({
      data: [
        operator({ email: "off@x.cl", name: "Olga", state: "OFFLINE" }),
        operator({
          email: "beto@x.cl",
          name: null,
          state: "TREATING",
          level: 3,
          tripId: "1736380",
        }),
        operator({}),
      ],
    });
    render(<UserStateCounter dict={{}} />);
    fireEvent.click(screen.getByRole("button"));

    const rows = screen.getAllByRole("listitem").map((r) => r.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Ana Pérez");
    expect(rows[1]).toContain("beto@x.cl");
    expect(rows[1]).toContain("critical condition");
    expect(rows[1]).toContain("1736380");
    expect(rows[2]).toContain("Olga");
  });

  it("shows nothing without operators or when the last read failed", () => {
    const error = new Error("503");
    for (const answer of [{ data: [] }, { error, data: [operator({})] }]) {
      operatorsMock.mockReturnValue(answer);
      const { container } = render(<UserStateCounter dict={{}} />);
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });
});
