import { describe, expect, it } from "vitest";
import { linkMenuItems, selectionLink } from "./selection-actions";

const rows = [
  { id: "T1", plate: "FL-1" },
  { id: "T7", plate: "" },
  { id: "T9", plate: "FL-9" },
];

describe("selectionLink", () => {
  it("joins a field of every selected row, by comma or a given separator", () => {
    expect(selectionLink('/report?ids={{join rows "id"}}', rows)).toBe(
      "/report?ids=T1%2CT7%2CT9"
    );
    expect(selectionLink('/p?plates={{join rows "plate" "|"}}', rows)).toBe(
      "/p?plates=FL-1%7CFL-9"
    );
  });

  it("keeps reserved characters inside the selection parameter", () => {
    const link = selectionLink('/r?ids={{join rows "id"}}&n={{count}}', [
      { id: "A#B&C" },
    ]);
    expect(link).toBe("/r?ids=A%23B%26C&n=1");
  });

  it("gives how many rows there are", () => {
    expect(selectionLink("/bulk?n={{count}}", rows)).toBe("/bulk?n=3");
  });

  it("reads only the rows' own fields", () => {
    expect(selectionLink('{{join rows "constructor"}}', rows)).toBe("");
  });
});

describe("linkMenuItems", () => {
  it("leaves out unnamed and unsafe links", () => {
    const items = linkMenuItems(
      [
        { name: "Ok", href: "/a", target: "_self" },
        { name: "", href: "/b", target: "_self" },
        { name: "Bad", href: "javascript:alert(1)", target: "_blank" },
      ],
      "k"
    );
    expect(items.map((item) => item.label)).toEqual(["Ok"]);
  });
});
