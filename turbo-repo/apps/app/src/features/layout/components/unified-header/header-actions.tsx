"use client";

import type { ReactNode } from "react";
import {
  useHeaderBreadcrumbAddonOutlet,
  useHeaderPageActionsOutlet,
} from "./header-page-actions-context";

/**
 * The unified header's action groups:
 *
 *   1. Page-based   — injected per route via <HeaderPageActions> (count badges,
 *                     view switchers, page-scoped buttons…). Empty on most
 *                     pages. Rendered by <HeaderPageActionsOutlet>, left of
 *                     the search.
 *   2. System-based — harness toggle, notifications, day/night toggle.
 *   3. User-based   — the user menu.
 *
 * Groups 2 and 3 are rendered by <HeaderActions>, right of the search.
 */
interface HeaderActionsProps {
  systemActions?: ReactNode;
  userActions?: ReactNode;
}

function Divider({ className = "" }: Readonly<{ className?: string }>) {
  return (
    <span
      aria-hidden="true"
      className={`mx-1 h-6 w-px shrink-0 bg-gray-200 dark:bg-gray-700 ${className}`}
    />
  );
}

/**
 * Portal target for page-based actions. Desktop only: below lg,
 * SectionHeader renders the same actions inline in the page instead, so the
 * header doesn't overflow. Collapses when no page has injected anything.
 */
export function HeaderPageActionsOutlet() {
  const setOutlet = useHeaderPageActionsOutlet();
  return (
    <>
      <div
        ref={setOutlet}
        data-testid="header-page-actions"
        className="peer hidden shrink-0 items-center gap-1 lg:flex lg:empty:hidden"
      />
      {/* Separates page controls from the search; hidden with the outlet. */}
      <Divider className="hidden lg:peer-[:not(:empty)]:block" />
    </>
  );
}

/** Slot right after the breadcrumb for page counters (<HeaderBreadcrumbAddon>). */
export function HeaderBreadcrumbAddonOutlet() {
  const setOutlet = useHeaderBreadcrumbAddonOutlet();
  return (
    <div
      ref={setOutlet}
      data-testid="header-breadcrumb-addon"
      className="ml-3 flex shrink-0 items-center gap-1 empty:hidden"
    />
  );
}

export function HeaderActions({
  systemActions,
  userActions,
}: Readonly<HeaderActionsProps>) {
  return (
    <div className="flex items-center gap-1">
      {/* 2. System-based */}
      {systemActions && (
        <div
          data-testid="header-system-actions"
          className="flex items-center gap-1"
        >
          {systemActions}
        </div>
      )}

      {/* 3. User-based */}
      {userActions && (
        <>
          <Divider />
          <div data-testid="header-user-actions" className="flex items-center">
            {userActions}
          </div>
        </>
      )}
    </div>
  );
}
