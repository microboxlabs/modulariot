"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Breadcrumb as FlowbiteBreadcrumb,
  BreadcrumbItem,
} from "flowbite-react";
import { HiHome } from "react-icons/hi";
import { HiPencilSquare } from "react-icons/hi2";
import { trDynamic } from "@/features/i18n/tr.service";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  SETTINGS_SECTION_LABEL,
  useOptionalSidebarContext,
} from "@/features/sidebar/context/sidebar-context";

/** Tailwind's lg: SecuredSidebar shows the desktop sidebar from here and the mobile one below. */
const DESKTOP_SIDEBAR_QUERY = "(min-width: 1024px)";

interface BreadcrumbProps {
  path: string[];
  lang?: string;
  rootIcon?: React.ReactNode;
  rightContent?: React.ReactNode[];
  dict: I18nRecord;
  disableLinks?: boolean;
  /**
   * Makes the first crumb a link, for a page that is one step inside another
   * (a dashboard inside "Dashboards"). Kept even with `disableLinks`.
   */
  rootHref?: string;
  /**
   * Links for crumbs after the first, by their index in `path` (the first is
   * `rootHref`'s). Kept even with `disableLinks`; the last crumb is never one.
   */
  crumbHrefs?: readonly (string | undefined)[];
  /** When true, clicking the last crumb turns it into an editable text field. */
  editableLast?: boolean;
  onEditLast?: (value: string) => void;
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({
  path,
  lang = "en",
  rootIcon = <HiHome className="mr-2 h-4 w-4" />,
  rightContent = [],
  dict,
  disableLinks = false,
  rootHref,
  crumbHrefs,
  editableLast = false,
  onEditLast,
}) => {
  const sidebar = useOptionalSidebarContext();
  const translatedPath = path.map((item) => trDynamic(item, dict));
  const lastIndex = translatedPath.length - 1;
  const lastValue = translatedPath[lastIndex] ?? "";
  const renameLabel = trDynamic("renameDashboard", dict);

  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(lastValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) setValue(lastValue);
  }, [lastValue, isEditing]);

  useEffect(() => {
    if (isEditing) inputRef.current?.select();
  }, [isEditing]);

  const commitEdit = useCallback(() => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== lastValue) {
      onEditLast?.(trimmed);
    } else {
      setValue(lastValue);
    }
    setIsEditing(false);
  }, [value, lastValue, onEditLast]);

  const cancelEdit = useCallback(() => {
    setValue(lastValue);
    setIsEditing(false);
  }, [lastValue]);

  const renderCrumb = (item: string, index: number) => {
    // Derived from the path prefix up to this level — stable and unique per
    // crumb, unlike the array index (see typescript:S6479).
    const key = path.slice(0, index + 1).join("/");

    if (index === 0) {
      return (
        <BreadcrumbItem icon={() => rootIcon} key={key}>
          {rootHref ? (
            <Link
              href={rootHref}
              className="underline-offset-2 hover:text-gray-900 hover:underline dark:hover:text-white"
            >
              {item}
            </Link>
          ) : (
            item
          )}
        </BreadcrumbItem>
      );
    }

    if (index === lastIndex && editableLast) {
      return (
        <BreadcrumbItem key={key}>
          {isEditing ? (
            <input
              ref={inputRef}
              autoFocus
              aria-label={renameLabel}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitEdit();
                else if (e.key === "Escape") cancelEdit();
              }}
              className="bg-transparent border-b border-gray-400 outline-none text-sm font-medium text-gray-700 dark:text-gray-300 focus:border-blue-500 dark:focus:border-blue-500"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              aria-label={renameLabel}
              title={renameLabel}
              className="group flex items-center gap-1.5 cursor-text hover:underline decoration-dashed underline-offset-2"
            >aaaa
              {item}
              <HiPencilSquare className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 dark:text-gray-500 dark:group-hover:text-gray-300" />
            </button>
          )}
        </BreadcrumbItem>
      );
    }

    const crumbHref = index < lastIndex ? crumbHrefs?.[index] : undefined;
    if (crumbHref) {
      return (
        <BreadcrumbItem key={key}>
          <Link
            href={crumbHref}
            className="underline-offset-2 hover:text-gray-900 hover:underline dark:hover:text-white"
          >
            {item}
          </Link>
        </BreadcrumbItem>
      );
    }

    // "Ajustes" has no page of its own: it opens the Ajustes menu, like the gear.
    if (path[index] === SETTINGS_SECTION_LABEL && sidebar) {
      return (
        <BreadcrumbItem key={key}>
          <button
            type="button"
            onClick={() => {
              // Below lg the desktop sidebar is hidden: open the mobile one on Ajustes.
              if (globalThis.matchMedia?.(DESKTOP_SIDEBAR_QUERY).matches) {
                sidebar.desktop.setActiveSection(SETTINGS_SECTION_LABEL);
              } else {
                sidebar.mobile.openSection(SETTINGS_SECTION_LABEL);
              }
            }}
            aria-expanded={
              sidebar.desktop.activeSection === SETTINGS_SECTION_LABEL ||
              (sidebar.mobile.isOpen &&
                sidebar.mobile.initialSection === SETTINGS_SECTION_LABEL)
            }
            className="cursor-pointer hover:text-gray-900 hover:underline underline-offset-2 dark:hover:text-white"
          >
            {item}
          </button>
        </BreadcrumbItem>
      );
    }

    return (
      <BreadcrumbItem
        key={key}
        href={
          disableLinks
            ? undefined
            : `/app/${lang}/${path.slice(1, index + 1).join("/")}`
        }
      >
        {item}
      </BreadcrumbItem>
    );
  };

  return (
    <div className="flex justify-between items-center">
      <FlowbiteBreadcrumb aria-label="Breadcrumb">
        {translatedPath.map((item, index) => renderCrumb(item, index))}
      </FlowbiteBreadcrumb>
      {rightContent.length > 0 && (
        <div className="flex items-center space-x-2">
          {rightContent.map((content, index) => (
            <React.Fragment key={index}>{content}</React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
