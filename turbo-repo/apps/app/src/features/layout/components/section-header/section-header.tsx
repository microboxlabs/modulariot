"use client";

import React from "react";
import {
  Breadcrumb,
  type BreadcrumbProps,
} from "@/features/common/components/Breadcrumb/Breadcrumb";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  HeaderBreadcrumb,
  HeaderBreadcrumbAddon,
  HeaderPageActions,
  useHasHeaderCrumbSlot,
} from "@/features/layout/components/unified-header/header-page-actions-context";

interface SectionHeaderProps {
  /** The breadcrumb's levels; the route's own trail shows without them. */
  path?: BreadcrumbProps["path"];
  breadcrumbDict?: I18nRecord;
  rootIcon?: React.ReactNode;
  breadcrumbLabel?: string;
  breadcrumbLoading?: boolean;
  /** Small read-only context right after the breadcrumb: a count, a version. */
  badge?: React.ReactNode;
  rightContent?: React.ReactNode;
  /**
   * Small page-wide controls (view switchers, count badges, live status).
   * Shown before rightContent in the header's page actions. Page buttons with labels, filters and
   * forms belong in rightContent instead.
   */
  headerActions?: React.ReactNode;
}

export function SectionHeader({
  path,
  breadcrumbDict,
  rootIcon,
  breadcrumbLabel,
  breadcrumbLoading,
  badge,
  rightContent,
  headerActions,
}: Readonly<SectionHeaderProps>) {
  const hasCrumbSlot = useHasHeaderCrumbSlot();
  const hasActions = Boolean(rightContent || headerActions);

  const breadcrumb: BreadcrumbProps | null = path
    ? {
        path,
        dict: breadcrumbDict,
        rootIcon,
        label: breadcrumbLabel,
        loading: breadcrumbLoading,
      }
    : null;

  // Inside the unified header this component renders nothing in the page: the
  // header shows its breadcrumb, badge and controls, and decides where they go
  // at each width. Without a unified header (tests) it is a strip of its own.
  if (hasCrumbSlot) {
    return (
      <>
        {breadcrumb && <HeaderBreadcrumb {...breadcrumb} />}
        {badge && <HeaderBreadcrumbAddon>{badge}</HeaderBreadcrumbAddon>}
        {hasActions && (
          <HeaderPageActions>
            {headerActions}
            {rightContent}
          </HeaderPageActions>
        )}
      </>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-900 w-full">
      <div className="px-5 h-[60px] flex items-center justify-between dark:text-white border-b border-gray-200 dark:border-gray-700">
        <div className="flex min-w-0 items-center gap-2">
          {breadcrumb && <Breadcrumb {...breadcrumb} />}
          {badge}
        </div>
        {hasActions && (
          <div className="flex items-center gap-2">
            {headerActions && (
              <div className="flex items-center gap-1">{headerActions}</div>
            )}
            {rightContent}
          </div>
        )}
      </div>
    </div>
  );
}
