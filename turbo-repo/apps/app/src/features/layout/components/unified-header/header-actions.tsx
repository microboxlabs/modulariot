"use client";

import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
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
 *                     the search; below lg, in the header's second row.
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

/** Portal target for page-based actions. Empty when no page has injected any. */
export function HeaderPageActionsOutlet({
  className,
}: Readonly<{ className?: string }>) {
  const setOutlet = useHeaderPageActionsOutlet();
  return (
    <div
      ref={setOutlet}
      data-header-slot
      data-testid="header-page-actions"
      className={twMerge(
        "peer flex shrink-0 items-center gap-1 empty:hidden",
        className
      )}
    />
  );
}

/** Follows the outlet and separates it from the search; hidden with it. */
export function HeaderPageActionsDivider() {
  return <Divider className="hidden peer-[:not(:empty)]:block" />;
}

/** Slot right after the breadcrumb for page counters (<HeaderBreadcrumbAddon>). */
export function HeaderBreadcrumbAddonOutlet({
  className,
}: Readonly<{ className?: string }>) {
  const setOutlet = useHeaderBreadcrumbAddonOutlet();
  return (
    <div
      ref={setOutlet}
      data-header-slot
      data-testid="header-breadcrumb-addon"
      className={twMerge(
        "flex shrink-0 items-center gap-2 empty:hidden",
        className
      )}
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
          className="flex items-center gap-2"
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
