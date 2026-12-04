"use client";

import type { ReactNode, Ref } from "react";
import { twMerge } from "tailwind-merge";
import { useViewportBelow } from "../../hooks/use-viewport-below";
import {
  HeaderActions,
  HeaderBreadcrumbAddonOutlet,
  HeaderPageActionsDivider,
  HeaderPageActionsOutlet,
} from "./header-actions";

/** Tailwind's lg. */
const LG = 1024;

/**
 * The unified page + system header.
 *
 *   ┌──────────────────────────────────────────────────────────────────────┐
 *   │ [Breadcrumbs]        [page]  [Search bar]  [ system | user ]         │  top row
 *   ├──────────────────────────────────────────────────────────────────────┤
 *   │ [counters]                                            [page controls] │  below lg
 *   └──────────────────────────────────────────────────────────────────────┘
 *
 * What gives way as the header narrows, first to last:
 *
 *   1. The search field, down to a square button.
 *   2. Below lg, the page's counters and controls move to a second row of
 *      their own, which only exists on pages that have any.
 *   3. Below md, the breadcrumb takes two lines, the level above over the
 *      page's name, and the theme toggle is hidden; below sm, the organization
 *      switcher too.
 *   4. The current page's name is cut with "…".
 *
 * The menu, the search button, the notifications and the user menu always show.
 */
interface UnifiedHeaderProps {
  /**
   * Far left of the top row, before the breadcrumb: the owl or the client's
   * logo, and the menu button below lg.
   */
  brand?: ReactNode;
  /** Left: breadcrumb trail for the current route. */
  breadcrumb: ReactNode;
  /** Center-right, between page and system actions: global search (SpotlightSearch). Collapses to a square button when narrow. */
  search?: ReactNode;
  /** Right, middle group: system actions (harness / notifications / theme). */
  systemActions?: ReactNode;
  /** Right, last group: the user menu. */
  userActions?: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
}

export function UnifiedHeader({
  brand,
  breadcrumb,
  search,
  systemActions,
  userActions,
  className,
  ref,
}: Readonly<UnifiedHeaderProps>) {
  const isNarrow = useViewportBelow(LG);
  return (
    <header
      ref={ref}
      data-testid="unified-header"
      className={twMerge(
        "z-20 flex w-full shrink-0 flex-col border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800",
        className
      )}
    >
      {/* Top row */}
      <div className="flex h-14 items-stretch">
        {/* Far left — optional brand mark, at least as wide as the sidebar rail
            (w-14) so a square one lines up with the icons below; a wide logo
            expands it. Divider separating it from the breadcrumb. */}
        {brand && (
          <div className="flex min-w-14 shrink-0 items-center justify-center border-r border-gray-200 dark:border-gray-700">
            {brand}
          </div>
        )}

        <div className="flex min-w-0 flex-1 items-center gap-2 px-3 sm:gap-3 sm:px-4">
          {/* Left — breadcrumbs, pinned to the far left. Takes the width of
              its content first; the search gets what is left over. */}
          <div className="flex min-w-0 shrink grow basis-auto items-center">
            {breadcrumb}
            {!isNarrow && <HeaderBreadcrumbAddonOutlet className="ml-1" />}
          </div>

          {/* Page-based actions, just left of the search */}
          {!isNarrow && (
            <>
              <HeaderPageActionsOutlet />
              <HeaderPageActionsDivider />
            </>
          )}

          {search && (
            <div className="max-w-sm min-w-9 shrink-0 grow-[999] basis-0">
              {search}
            </div>
          )}

          {/* Right — system actions + user menu, pinned to the far right.
              -ml-1 trims the row's gap-3 to the 8px used inside the group. */}
          <div className="-ml-1 flex shrink-0 items-center justify-end">
            <HeaderActions
              systemActions={systemActions}
              userActions={userActions}
            />
          </div>
        </div>
      </div>

      {/* Second row, below lg: the page's own counters and controls */}
      {isNarrow && (
        <div
          data-testid="header-page-row"
          className="hidden min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-200 px-3 py-1.5 has-[[data-header-slot]:not(:empty)]:flex sm:px-4 dark:border-gray-700"
        >
          <HeaderBreadcrumbAddonOutlet />
          <HeaderPageActionsOutlet className="ml-auto max-w-full shrink flex-wrap justify-end" />
        </div>
      )}
    </header>
  );
}
