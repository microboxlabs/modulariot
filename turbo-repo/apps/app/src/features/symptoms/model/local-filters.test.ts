import { describe, expect, it } from "vitest";
import type { TableItemType } from "../components/table-item.type";
import {
  activeBucketOf,
  hasLocalFilters,
  locallyFiltered,
  recurrenceBucketOf,
  slaStateOf,
} from "./local-filters";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

function row(over: Partial<TableItemType>): TableItemType {
  return {
    id: "1",
    condition: "critic",
    icu_code: "3",
    licensePlate: "AB12",
    time: "",
    trip: "T1",
    driver: "Elvis Aravena",
    date: ago(2),
    service: "",
    alertType: "Lost Signal",
    status: null,
    last_assigned_to: null,
    sla_minutes: null,
    recurrence_events: 0,
    ...over,
  };
}

describe("the symptoms list's own filters", () => {
  it("puts a case in its time-active bucket, until now or until it closed", () => {
    expect(activeBucketOf(row({ date: ago(0.5) }), NOW)).toBe("lt1h");
    expect(activeBucketOf(row({ date: ago(5) }), NOW)).toBe("h1_d1");
    expect(activeBucketOf(row({ date: ago(48) }), NOW)).toBe("d1_d7");
    expect(activeBucketOf(row({ date: ago(700) }), NOW)).toBe("gt7d");
    expect(
      activeBucketOf(row({ date: ago(700), endDate: ago(699.5) }), NOW)
    ).toBe("lt1h");
  });

  it("reads the SLA's state from its badge colour", () => {
    expect(slaStateOf("failure")).toBe("overdue");
    expect(slaStateOf("warning")).toBe("due_soon");
    expect(slaStateOf("success")).toBe("on_time");
    expect(slaStateOf(undefined)).toBe("none");
  });

  it("counts this time in the recurrence", () => {
    expect(recurrenceBucketOf(row({ recurrence_events: 0 }))).toBe("first");
    expect(recurrenceBucketOf(row({ recurrence_events: 4 }))).toBe("few");
    expect(recurrenceBucketOf(row({ recurrence_events: 22 }))).toBe("many");
  });

  it("keeps the rows every filter lets through", () => {
    const rows = [
      row({ id: "a", driver: "ELVIS ARAVENA", recurrence_events: 22 }),
      row({ id: "b", driver: "Ana Núñez", recurrence_events: 22 }),
      row({ id: "c", driver: "Elvis Aravena", recurrence_events: 0 }),
    ];
    const params = new URLSearchParams("driver_name=aravena&recurrence=many");
    expect(hasLocalFilters(params)).toBe(true);
    expect(
      locallyFiltered(rows, params, () => undefined, NOW).map((r) => r.id)
    ).toEqual(["a"]);
    expect(
      locallyFiltered(
        rows,
        new URLSearchParams("driver_name=nunez"),
        () => undefined,
        NOW
      ).map((r) => r.id)
    ).toEqual(["b"]);
  });

  it("leaves the rows alone without them", () => {
    const rows = [row({})];
    const params = new URLSearchParams("asset_id=AB");
    expect(hasLocalFilters(params)).toBe(false);
    expect(locallyFiltered(rows, params, () => undefined)).toBe(rows);
  });
});

describe("the plate-or-trip terms", () => {
  const rows = [
    row({ id: "a", licensePlate: "AB12", trip: "9981" }),
    row({ id: "b", licensePlate: "ZZ99", trip: "9981" }),
    row({ id: "c", licensePlate: "AB12", trip: "5555" }),
    row({ id: "d", licensePlate: "QQ00", trip: "1111" }),
  ];
  const ids = (query: string) =>
    locallyFiltered(rows, new URLSearchParams(query), () => undefined, NOW).map(
      (r) => r.id
    );

  it("shows what carries any term, the ones with most terms first", () => {
    expect(ids("terms=ab12,9981")).toEqual(["a", "b", "c"]);
    expect(ids("terms=9981,ab12")).toEqual(["a", "b", "c"]);
  });

  it("counts a term once, on plate and trip alike, and is a local filter", () => {
    expect(ids("terms=9981")).toEqual(["a", "b"]);
    expect(hasLocalFilters(new URLSearchParams("terms=9981"))).toBe(true);
  });
});
