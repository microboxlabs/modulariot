/**
 * What a dashboard looks like while it loads: grey blocks where the header
 * and the dashlets will be, instead of a "Loading…" line. The text stays for
 * screen readers only.
 */

const BLOCK = "animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700";

/** Dashlet-shaped blocks on the dashboard's 24-column grid. */
export function DashboardGridSkeleton() {
  return (
    <div
      aria-hidden
      className="grid gap-4"
      style={{
        gridTemplateColumns: "repeat(24, minmax(0, 1fr))",
        gridAutoRows: "minmax(150px, 1fr)",
      }}
    >
      <div className={`col-span-12 ${BLOCK}`} />
      <div className={`col-span-12 ${BLOCK}`} />
      <div className={`col-span-8 ${BLOCK}`} />
      <div className={`col-span-8 ${BLOCK}`} />
      <div className={`col-span-8 ${BLOCK}`} />
      <div className={`col-span-16 ${BLOCK}`} />
      <div className={`col-span-8 ${BLOCK}`} />
    </div>
  );
}

/** A whole dashboard page: its trail and buttons load into the main header, so only the grid shows here. */
export function DashboardSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <output
      aria-busy="true"
      className="flex h-full w-full flex-col overflow-hidden"
    >
      <span className="sr-only">{label}</span>
      <div className="min-h-0 flex-1 p-4">
        <DashboardGridSkeleton />
      </div>
    </output>
  );
}
