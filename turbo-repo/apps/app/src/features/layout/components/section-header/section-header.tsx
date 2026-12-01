"use client";

import React from "react";
import { Breadcrumb } from "@/features/common/components/Breadcrumb/Breadcrumb";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  HeaderPageActions,
  useHasHeaderPageActionsOutlet,
} from "@/features/layout/components/unified-header/header-page-actions-context";

interface SectionHeaderProps {
  path?: string[];
  leftContent?: React.ReactNode;
  breadcrumbDict?: I18nRecord;
  lang?: string;
  rootIcon?: React.ReactNode;
  /** Makes the first crumb a link back to the page this one is inside. */
  rootHref?: string;
  /** Links for the crumbs after the first, by index in `path`. */
  crumbHrefs?: readonly (string | undefined)[];
  rightContent?: React.ReactNode;
  /**
   * Small page-wide controls (view switchers, count badges, live status).
   * Shown in the unified header's page-actions group on desktop and inline
   * next to rightContent below lg. Page buttons with labels, filters and
   * forms belong in rightContent instead.
   */
  headerActions?: React.ReactNode;
  /** When true, clicking the last breadcrumb crumb turns it into an editable text field. */
  editableLastCrumb?: boolean;
  onEditLastCrumb?: (value: string) => void;
}

export function SectionHeader({
  path,
  leftContent,
  breadcrumbDict,
  lang,
  rootIcon,
  rootHref,
  crumbHrefs,
  rightContent,
  headerActions,
  editableLastCrumb,
  onEditLastCrumb,
}: Readonly<SectionHeaderProps>) {
  const hasHeaderOutlet = useHasHeaderPageActionsOutlet();
  // Without a unified header the actions stay inline at every size.
  const inlineActionsClass = hasHeaderOutlet ? "lg:hidden" : "";

  return (
    <div className="bg-white dark:bg-gray-900 w-full">
      {headerActions && hasHeaderOutlet && (
        <HeaderPageActions>{headerActions}</HeaderPageActions>
      )}
      <div className="px-5 h-[60px] flex items-center justify-between dark:text-white border-b border-gray-200 dark:border-gray-700">
        {leftContent ?? (
          path && breadcrumbDict ? (
            <Breadcrumb
              path={path}
              lang={lang}
              rootIcon={rootIcon}
              rootHref={rootHref}
              crumbHrefs={crumbHrefs}
              dict={breadcrumbDict}
              disableLinks
              editableLast={editableLastCrumb}
              onEditLast={onEditLastCrumb}
            />
          ) : null
        )}
        {(rightContent || headerActions) && (
          <div className="flex items-center gap-2">
            {headerActions && (
              <div className={`flex items-center gap-1 ${inlineActionsClass}`}>
                {headerActions}
              </div>
            )}
            {rightContent}
          </div>
        )}
      </div>
    </div>
  );
}
