import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsSelectField } from "./settings-fields";

vi.mock("../../context/dashboard-context", () => ({
  useOptionalDashboard: () => ({
    hostAccess: { canEdit: true, canManagePermissions: false },
    dictionary: { dashboard: { requiresMigration: "requires migration" } },
  }),
}));
afterEach(cleanup);

describe("host data source settings", () => {
  it.each(["pgrest", "dynamic"])(
    "represents an existing %s source without silently changing it",
    (value) => {
      const onChange = vi.fn();
      render(
        <SettingsSelectField
          id="source"
          label="Source"
          value={value}
          onChange={onChange}
          options={[
            { value: "static", label: "Static" },
            { value: "planner", label: "Saved query" },
            { value: "pgrest", label: "PGREST" },
            { value: "dynamic", label: "Direct URL" },
          ]}
        />
      );
      // The field shows the current source, marked as needing migration.
      const field = screen.getByRole("button", { name: "Source" });
      expect(field.textContent).toMatch(/requires migration/);
      fireEvent.click(field);
      const items = screen.getAllByRole("menuitem");
      expect(items).toHaveLength(3);
      const current = screen.getByRole("button", {
        name: /requires migration/,
      });
      expect((current as HTMLButtonElement).disabled).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    }
  );
});
