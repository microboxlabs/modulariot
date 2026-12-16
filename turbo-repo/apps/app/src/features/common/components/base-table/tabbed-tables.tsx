"use client";

import { type ComponentProps, type FC, type ReactNode, useState } from "react";
import { SegmentedControl } from "@/features/common/components/segmented-control";

export interface TableTab<K extends string> {
  readonly key: K;
  readonly label: string;
  readonly icon?: FC<ComponentProps<"svg">>;
  readonly table: ReactNode;
}

/**
 * Several tables in the same place, one at a time: the "Tarjetas / Lista"
 * selector on the page, as wide as the table, and the chosen table in its own
 * box under it.
 */
export function TabbedTables<K extends string>({
  label,
  tabs,
}: Readonly<{
  /** What the selector chooses, for screen readers. */
  label: string;
  tabs: readonly TableTab<K>[];
}>) {
  const [current, setCurrent] = useState<K | undefined>(tabs[0]?.key);
  const tab = tabs.find(({ key }) => key === current) ?? tabs[0];
  if (!tab) return null;

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      <div className="shrink-0 overflow-x-auto">
        <SegmentedControl
          kind="tabs"
          label={label}
          options={tabs}
          value={tab.key}
          onChange={setCurrent}
          fill
          className="min-w-max whitespace-nowrap"
        />
      </div>
      <div
        key={tab.key}
        role="tabpanel"
        aria-label={tab.label}
        className="min-h-0 flex-1"
      >
        {tab.table}
      </div>
    </div>
  );
}
