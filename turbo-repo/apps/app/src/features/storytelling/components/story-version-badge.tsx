"use client";

import Link from "next/link";
import { HiOutlineClock } from "react-icons/hi2";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { headerCountClass } from "@/features/layout/components/unified-header/header-count";
import { tr } from "@/features/i18n/tr.service";

interface StoryVersionBadgeProps {
  readonly label: string;
  /** basePath-relative href to the versions page. */
  readonly href: string;
  readonly dict: I18nRecord;
}

/** Breadcrumb badge showing the story's current version — click through to
 * the iteration tree. */
export default function StoryVersionBadge({ label, href, dict }: StoryVersionBadgeProps) {
  return (
    <Link
      href={href}
      title={tr("version.badgeTitle", dict, { label })}
      className={`${headerCountClass} gap-1 transition-colors hover:bg-gray-200 hover:text-gray-900 dark:hover:bg-gray-600 dark:hover:text-white`}
    >
      <HiOutlineClock className="h-3.5 w-3.5" />
      {tr("version.badgeLabel", dict, { label })}
    </Link>
  );
}
