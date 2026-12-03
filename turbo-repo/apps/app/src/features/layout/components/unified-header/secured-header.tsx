"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HiHome, HiMenuAlt1, HiX } from "react-icons/hi";
import { LynxMark } from "@modulariot/ui/brand/logo";
import { twMerge } from "tailwind-merge";
import { Breadcrumb } from "@/features/common/components/Breadcrumb/Breadcrumb";
import { useSidebarContext } from "@/features/sidebar/context/sidebar-context";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { visiblePages } from "@/features/layout/models/pages";
import {
  isSegmentPrefix,
  pathNameWithoutLanguage,
} from "@/features/layout/utils/utils";
import type { SecuredNavBarProps } from "../secured-navbar/secured-navbar.types";
import SpotlightSearch from "../secured-navbar/spotlight-search/spotlight-search";
import OrgSwitcher from "../secured-navbar/org-switcher/org-switcher";
import UserDropdown from "../user-dropdown/user-dropdown";
import { OrgLogo } from "./org-logo";
import { SystemActions } from "./system-actions";
import { UnifiedHeader } from "./unified-header";
import { useHeaderCrumbSlot } from "./header-page-actions-context";

/**
 * Breadcrumb trail for the current route, derived from the nav model so it
 * matches the sidebar's own labels: [section, page]. Routes the model doesn't
 * know show only the name of their first segment (the rest can be ids or link
 * tokens), or "Home" when it has none.
 */
function useRouteCrumbs(dict: I18nRecord) {
  const pathname = pathNameWithoutLanguage(usePathname());
  return useMemo(() => {
    const sidebarDict = (((dict.layout as I18nRecord)?.secured as I18nRecord)
      ?.sidebar ?? {}) as I18nRecord;
    for (const page of visiblePages(true, true, true)) {
      const child = page.items?.find(
        (c) => c.href && isSegmentPrefix(c.href, pathname)
      );
      if (child || (page.href && isSegmentPrefix(page.href, pathname))) {
        return {
          icon: page.icon,
          path: [
            trDynamic(page.label, sidebarDict),
            ...(child ? [trDynamic(child.label, sidebarDict)] : []),
          ],
        };
      }
    }
    const [section = "home"] = pathname.split("/").filter(Boolean);
    const key = section in sidebarDict ? section : "home";
    return { icon: undefined, path: [trDynamic(key, sidebarDict)] };
  }, [pathname, dict]);
}

/** Read by the layout's content offset and the harness chat panel, which sit
 * below this fixed header. Falls back to the top row's 3.5rem until measured. */
const HEADER_HEIGHT_VAR = "--secured-header-height";

/**
 * Publishes the header's rendered height as a CSS variable on <html>, so the
 * content below follows it when the route's filter row appears or wraps.
 */
function useHeaderHeightVar() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty(HEADER_HEIGHT_VAR, `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(HEADER_HEIGHT_VAR);
    };
  }, []);
  return ref;
}

/**
 * The unified header wired for the secured layout: owl square (hamburger below
 * lg), breadcrumb, spotlight search, and the page / system / user action
 * groups. Pages fill it through SectionHeader; the route's filter bar sits
 * below it, in SecuredLayout.
 */
export function SecuredHeader({
  messages,
  dict,
  isSeachEnabled = true,
  isHarnessSettingsEnabled = false,
  isDashboardServerEnabled = false,
  initialOrgLogo,
  initialOrgLogoDark,
}: Readonly<SecuredNavBarProps & { dict: I18nRecord }>) {
  const { mobile } = useSidebarContext();
  const crumbs = useRouteCrumbs(dict);
  const Icon = crumbs.icon ?? HiHome;
  const headerRef = useHeaderHeightVar();
  const crumbSlot = useHeaderCrumbSlot();

  return (
    <UnifiedHeader
      ref={headerRef}
      className="fixed inset-x-0 top-0 z-30"
      brand={
        <>
          <button
            type="button"
            onClick={mobile.toggle}
            className={twMerge(
              "cursor-pointer rounded p-2 text-gray-600 lg:hidden",
              "hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400",
              "dark:hover:bg-gray-700 dark:hover:text-white"
            )}
          >
            <span className="sr-only">Toggle sidebar</span>
            {mobile.isOpen ? (
              <HiX className="h-6 w-6" />
            ) : (
              <HiMenuAlt1 className="h-6 w-6" />
            )}
          </button>
          <Link
            href="/"
            aria-label="ModularIoT"
            className="hidden text-gray-900 lg:block dark:text-white"
          >
            <LynxMark className="h-8 w-8" />
          </Link>
        </>
      }
      breadcrumb={
        <>
          <OrgLogo
            initialLogo={initialOrgLogo}
            initialLogoDark={initialOrgLogoDark}
            alt={tr("common.organizationLogoAlt", dict)}
          />
          {/* A page can define its own trail with <HeaderBreadcrumb>; the
              route-derived one shows only while none does. */}
          <div ref={crumbSlot.setOutlet} className="contents" />
          {!crumbSlot.overridden && (
            <Breadcrumb
              path={crumbs.path.map((label) => ({ label }))}
              rootIcon={<Icon />}
            />
          )}
        </>
      }
      search={
        isSeachEnabled ? (
          <SpotlightSearch
            dict={dict}
            isHarnessSettingsEnabled={isHarnessSettingsEnabled}
            isDashboardServerEnabled={isDashboardServerEnabled}
          />
        ) : undefined
      }
      systemActions={
        <>
          <OrgSwitcher dict={dict} />
          <SystemActions dict={dict} isSearchEnabled={isSeachEnabled} />
        </>
      }
      userActions={<UserDropdown messages={messages} />}
    />
  );
}
