import type { ReactNode } from "react";

/**
 * The full-width filter row under the breadcrumb bar, as in the dashboards, the
 * kanban and the control tower. min-h-12 matches the secondary panel's header
 * beside it, so both rows close on the same line.
 */
export default function FilterStrip({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-12 w-full shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-2 py-2 dark:border-gray-700 dark:bg-gray-900">
      {children}
    </div>
  );
}
