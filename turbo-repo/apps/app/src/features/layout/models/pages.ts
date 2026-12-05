import CalendarIcon from "@/features/icons/calendar";
import ClipboardIcon from "@/features/icons/clipboard";
import HomeIcon from "@/features/icons/home";
import PeopleIcon from "@/features/icons/people";
import { SidebarItem } from "../types/common.types";
import FaBookIcon from "@/features/icons/FaBook";
import VideoCameraIcon from "@/features/icons/video-camera";
import { FaDev, FaTruckLoading } from "react-icons/fa";
import {
  HiCog,
  HiLightningBolt,
  HiOutlineMap,
  HiOutlineTruck,
} from "react-icons/hi";
import { HiOutlineSquares2X2, HiSparkles } from "react-icons/hi2";
import { LuTowerControl } from "react-icons/lu";
import type { FC, ComponentProps } from "react";
import pagesConfig from "./pages-config.json";
import {
  PLATFORM_SCOPE_PAGES,
  PLATFORM_SCOPE_SETTINGS,
} from "@/features/common/platform-scope";
import { boardEnabled, KANBAN_SECTIONS } from "./board-module";
import { dashboardModuleEnabled } from "./dashboard-module";

const PAGE_ICONS: Record<string, FC<ComponentProps<"svg">>> = {
  home: HomeIcon,
  dashboardServer: HiOutlineSquares2X2 as FC<ComponentProps<"svg">>,
  calendar: CalendarIcon,
  kanban: ClipboardIcon,
  tasks: FaBookIcon,
  trips: HiOutlineMap as FC<ComponentProps<"svg">>,
  controlTower: LuTowerControl as FC<ComponentProps<"svg">>,
  liveStreams: VideoCameraIcon,
  collaboratorsManagement: PeopleIcon,
  whereIsMyLoad: FaTruckLoading as FC<ComponentProps<"svg">>,
  fleet: HiOutlineTruck as FC<ComponentProps<"svg">>,
  integrations: HiLightningBolt as FC<ComponentProps<"svg">>,
  storytelling: HiSparkles as FC<ComponentProps<"svg">>,
  settings: HiCog as FC<ComponentProps<"svg">>,
  dev: FaDev as FC<ComponentProps<"svg">>,
};

/**
 * The reference-only "Dev" section: Extensions/Components galleries for
 * whoever builds the harness's chat tool integrations, not a page real users
 * reach. Hidden unless dev tools are switched on.
 */
export const DEV_PAGE_LABEL = "dev";

/**
 * Storytelling is hidden unless ENABLE_STORYTELLING is switched on, same
 * mechanism as DEV_PAGE_LABEL above.
 */
export const STORYTELLING_PAGE_LABEL = "storytelling";

/** The server-backed dashboard workspace, hidden unless ENABLE_DASHBOARD_SERVER is "true". */
export const DASHBOARD_SERVER_PAGE_LABEL = "dashboardServer";

/** Home, the dashboards stored in the app, hidden when DASHBOARD_MODULE is "server". */
export const LEGACY_DASHBOARDS_PAGE_LABEL = "home";

// cpd-off — sidebar configuration data, structural repetition is intentional
/**
 * Every registered page, Dev included. Anything that *renders* navigation
 * should go through `visiblePages()` / `useVisiblePages()` instead, so the
 * Dev section is filtered consistently in both places that build nav (the
 * sidebar and Spotlight).
 */
export const pages: SidebarItem[] = pagesConfig.map((p) => ({
  ...p,
  icon: PAGE_ICONS[p.label],
  totals: {},
  items: (p.items ?? []).map((c) => ({ ...c, totals: {} })),
})) as SidebarItem[];
// cpd-on

/**
 * `pages` minus the Dev section unless dev tools are enabled, minus
 * Storytelling unless storytelling testing is enabled, and minus the
 * dashboard workspace unless `ENABLE_DASHBOARD_SERVER` is on. That last flag
 * is server-only and reaches the client as a prop from SecuredLayout.
 *
 * Both flags arrive as arguments rather than being read here because they
 * come from the runtime config (`ENABLE_DEV_TOOLS` / `ENABLE_STORYTELLING`,
 * fetched from /api/runtime-config) instead of a build-time `NEXT_PUBLIC_`
 * var. That's what lets one built image be on in dev and off in prod; a
 * NEXT_PUBLIC_ value is inlined at build time and can't be changed per
 * deploy. Module scope can't await that fetch, so the filter moved out to
 * the consumers — see `useVisiblePages`.
 */
export function visiblePages(
  devToolsEnabled: boolean,
  storytellingEnabled: boolean,
  dashboardServerEnabled: boolean,
  boardModule: string | null = "",
  dashboardModule: string | null = ""
): SidebarItem[] {
  return pages.filter((p) => {
    if (KANBAN_SECTIONS.has(p.label)) {
      return boardModule !== null && boardEnabled("kanban", boardModule);
    }
    if (p.label === "trips") {
      return boardModule !== null && boardEnabled("trips", boardModule);
    }
    if (p.label === DEV_PAGE_LABEL) return devToolsEnabled;
    if (p.label === STORYTELLING_PAGE_LABEL) return storytellingEnabled;
    if (p.label === DASHBOARD_SERVER_PAGE_LABEL) {
      return (
        dashboardServerEnabled &&
        dashboardModule !== null &&
        dashboardModuleEnabled("server", dashboardModule)
      );
    }
    if (p.label === LEGACY_DASHBOARDS_PAGE_LABEL) {
      return (
        dashboardModule !== null &&
        dashboardModuleEnabled("legacy", dashboardModule)
      );
    }
    return true;
  });
}

const HARNESS_SETTINGS_HREF = "/users/settings/harness";
const PLATFORM_SETTINGS_HREF = "/users/settings/platform";
const PRODUCTS_SETTINGS_HREF = "/users/settings/products";
/** Settings entries only platform owners may open. */
const PLATFORM_OWNER_HREFS = [PLATFORM_SETTINGS_HREF, PRODUCTS_SETTINGS_HREF];
const GPS_SETTINGS_HREF = "/users/settings/gps";
const FLEET_HREF = "/fleet";
export const HARNESS_LEARNING_HREF = "/harness/learning";

/** Which flag decides whether a gated Settings entry is offered. */
export interface SettingsGates {
  /** `ENABLE_HARNESS_SETTINGS` on the deployment. */
  readonly harness: boolean;
  /** Whether the signed-in user holds `PLATFORM_OWNER`. */
  readonly platformOwner: boolean;
  /** Whether the signed-in user may train the assistant (`HARNESS_TRAINER`). */
  readonly trainer: boolean;
  /** Whether the signed-in user may view the GPS integration (`gps:view`). */
  readonly gps: boolean;
  /** Whether the signed-in user may view the fleet (`fleet:assets.view`). */
  readonly fleet: boolean;
  /** Whether the active scope is the platform rather than an organization. */
  readonly platformScope?: boolean;
}

const SETTINGS_LABEL = "settings";

/**
 * In the platform scope only the pages the platform has remain: Settings, with the entries that
 * exist for the platform, and the job console.
 */
function platformScopePages(input: SidebarItem[]): SidebarItem[] {
  return input
    .filter(
      (page) =>
        page.label === SETTINGS_LABEL ||
        (!!page.href && PLATFORM_SCOPE_PAGES.includes(page.href))
    )
    .map((page) => ({
      ...page,
      items: (page.items ?? []).filter(
        (item) => !!item.href && PLATFORM_SCOPE_SETTINGS.includes(item.href)
      ),
    }));
}

/**
 * Strips the Settings entries the caller cannot use, and the Fleet page
 * when the caller cannot view it.
 *
 * Shared by the sidebar and Spotlight so an entry cannot be missing from one
 * nav surface and reachable through the other — which is what would happen if
 * each applied its own href checks.
 */
export function filterSettings(
  input: SidebarItem[],
  gates: SettingsGates
): SidebarItem[] {
  if (gates.platformScope) return platformScopePages(input);
  if (
    gates.harness &&
    gates.platformOwner &&
    gates.trainer &&
    gates.gps &&
    gates.fleet
  ) {
    return input;
  }

  const pages = gates.fleet
    ? input
    : input.filter((page) => page.href !== FLEET_HREF);
  return pages.map((page) => ({
    ...page,
    items: (page.items ?? []).filter((item) => {
      if (!gates.harness && item.href === HARNESS_SETTINGS_HREF) return false;
      if (!gates.trainer && item.href === HARNESS_LEARNING_HREF) return false;
      if (!gates.gps && item.href === GPS_SETTINGS_HREF) return false;
      return (
        gates.platformOwner || !PLATFORM_OWNER_HREFS.includes(item.href ?? "")
      );
    }),
  }));
}
