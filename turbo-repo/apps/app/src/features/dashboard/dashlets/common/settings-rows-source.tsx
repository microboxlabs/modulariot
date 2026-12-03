"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { RowsSource } from "./source-rows";

const SettingsRowsSourceContext = createContext<RowsSource | undefined>(
  undefined
);

/**
 * Where the dashlet being edited gets its rows, for the settings' fields that
 * show its data (the ƒ picker's values and preview). Given by SettingsShell.
 */
export function SettingsRowsSourceProvider({
  source,
  children,
}: Readonly<{ source?: RowsSource; children: ReactNode }>) {
  // The source is rebuilt each render; keep one object while it is the same.
  const key = JSON.stringify(source ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => source, [key]);
  return (
    <SettingsRowsSourceContext.Provider value={value}>
      {children}
    </SettingsRowsSourceContext.Provider>
  );
}

export function useSettingsRowsSource(): RowsSource | undefined {
  return useContext(SettingsRowsSourceContext);
}
