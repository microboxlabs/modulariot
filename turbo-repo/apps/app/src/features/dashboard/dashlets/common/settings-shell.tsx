"use client";

import type { ComponentProps, FC, ReactNode } from "react";
import { SettingsRowsSourceProvider } from "./settings-rows-source";
import { SETTINGS_FIELDS_SURFACE_CLASS } from "./settings-layout";
import type { RowsSource } from "./source-rows";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  HiOutlineChartBar,
  HiOutlineCircleStack,
  HiOutlineMagnifyingGlass,
  HiXMark,
} from "react-icons/hi2";
import { TextInput } from "flowbite-react";
import { SettingsPanel } from "@microboxlabs/miot-dashboard-ui/react";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { SettingsDrawer } from "./settings-drawer";
import { useDirtySettings } from "./dirty-settings-context";
import { normalizeSearch, SettingsSearchContext } from "./settings-search";

// ============================================================================
// Bridge — propagates the externally-computed isDirty flag into the context
// that lives inside SettingsDrawer's DirtySettingsProvider.
// ============================================================================

function DirtyStateBridge({ isDirty }: Readonly<{ isDirty: boolean }>) {
  const { registerDirty } = useDirtySettings();
  useEffect(() => {
    registerDirty(isDirty);
    return () => registerDirty(false);
  }, [isDirty, registerDirty]);
  return null;
}

// ============================================================================
// Types
// ============================================================================

export interface SettingsTab {
  /** Unique identifier for the tab */
  id: string;
  /** Display label (already translated) */
  label: string;
  /** Tab panel content */
  content: ReactNode;
  /** Drawn before the label in the tab selector */
  icon?: FC<ComponentProps<"svg">>;
}

export interface SettingsShellProps {
  /** Whether the drawer is open */
  isOpen: boolean;
  /** Callback when drawer should close */
  onClose: () => void;
  /** Callback when save button is clicked */
  onSave: () => void;
  /** Dictionary for internationalization */
  dictionary: I18nRecord;
  /**
   * Tabbed layout: pass an array of tabs.
   * When provided, `children` is ignored.
   */
  tabs?: SettingsTab[];
  /**
   * Single-pane layout: pass content directly.
   * Only used when `tabs` is not provided.
   */
  children?: ReactNode;
  /** Content rendered above the save button (e.g. refresh interval select) */
  footer?: ReactNode;
  /** Drawer width override */
  className?: string;
  /** Title in the drawer header */
  title?: string;
  /** Widget ID for anchor link */
  widgetId?: string;
  /** Whether the settings form has unsaved changes */
  isDirty?: boolean;
  /** className applied to the scrollable content area (default: "p-4") */
  contentClassName?: string;
  /**
   * Where the dashlet's rows come from, as being edited: lets its template
   * fields' ƒ picker offer the data's values and preview the result.
   */
  rowsSource?: RowsSource;
}

// ============================================================================
// Component
// ============================================================================

/**
 * Builds the standard visualization + data provider tabs used by most dashlet settings.
 * Eliminates the duplicated tabs array construction across dashlet files.
 */
export function buildStandardTabs(
  dictionary: I18nRecord,
  visualizationTab: ReactNode,
  dataTab: ReactNode
): SettingsTab[] {
  return [
    {
      id: "visualization",
      label: tr("dashboard.settings.visualization", dictionary),
      content: visualizationTab,
      icon: HiOutlineChartBar,
    },
    {
      id: "data",
      label: tr("dashboard.settings.dataProvider", dictionary),
      content: dataTab,
      icon: HiOutlineCircleStack,
    },
  ];
}

/**
 * Unified settings shell for all dashlet settings.
 *
 * Supports two layout modes:
 * - **Tabbed**: pass `tabs` array → renders tab bar + active panel
 * - **Single-pane**: pass `children` → renders content directly
 *
 * Automatically integrates with DirtySettingsContext (provided by SettingsDrawer):
 * - Disables Save button when no changes have been made
 * - Registers onSave as save-and-close for the unsaved-changes modal
 */
export function SettingsShell({
  isOpen,
  onClose,
  onSave,
  dictionary,
  tabs,
  children,
  footer,
  className,
  title,
  widgetId,
  isDirty = false,
  contentClassName,
  rowsSource,
}: Readonly<SettingsShellProps>) {
  return (
    <SettingsDrawer
      open={isOpen}
      onClose={onClose}
      className={className}
      title={title}
      widgetId={widgetId}
      dictionary={dictionary}
    >
      <DirtyStateBridge isDirty={isDirty} />
      <SettingsRowsSourceProvider source={rowsSource}>
        <SettingsShellContent
          onSave={onSave}
          dictionary={dictionary}
          tabs={tabs}
          footer={footer}
          contentClassName={contentClassName}
        >
          {children}
        </SettingsShellContent>
      </SettingsRowsSourceProvider>
    </SettingsDrawer>
  );
}

// ============================================================================
// Inner content — reads context for dirty state + registers save callback
// ============================================================================

interface SettingsShellContentProps {
  onSave: () => void;
  dictionary: I18nRecord;
  tabs?: SettingsTab[];
  children?: ReactNode;
  footer?: ReactNode;
  contentClassName?: string;
}

/** Room on the right for the clear button, and no native clear of its own. */
const SEARCH_INPUT_THEME = {
  field: {
    input: {
      base: "[&::-webkit-search-cancel-button]:appearance-none",
      withRightIcon: { off: "pr-9" },
    },
  },
};

/**
 * One surface for the whole drawer: `miot-settings-drawer` gives the panel
 * the drawer's own background and divider gray (see globals.css; the
 * package's stylesheet is not in a Tailwind layer, so utilities lose to it).
 *
 * Dark mode layers, the higher the lighter: title bar, search and footer
 * (gray-700/50) > section headers (gray-800, the drawer) > open sections
 * (gray-900/50) > every field (one solid fill, a step darker than an open
 * section wherever the field sits), a well cut into it.
 * Literal class strings: Tailwind only finds whole names in the source.
 * The fields' fill is forced here so every input, select and textarea in the
 * drawer shares it, whatever component draws it.
 */
const PANEL_SURFACE_CLASS = `flex min-h-0 flex-1 flex-col ${SETTINGS_FIELDS_SURFACE_CLASS}`;

// ----------------------------------------------------------------------------
// Search across tabs
// ----------------------------------------------------------------------------

function sectionsIn(root: ParentNode): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>("[data-settings-section]")
  );
}

/** Matching (still shown) sections per tab, by the tabs' wrappers. */
function countMatchesByTab(root: HTMLElement): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const panel of Array.from(
    root.querySelectorAll<HTMLElement>("[data-settings-tab]")
  )) {
    const id = panel.dataset.settingsTab ?? "";
    counts[id] = sectionsIn(panel).filter((section) => !section.hidden).length;
  }
  return counts;
}

function sameCounts(
  a: Record<string, number>,
  b: Record<string, number>
): boolean {
  const keys = Object.keys(b);
  return (
    keys.length === Object.keys(a).length &&
    keys.every((key) => a[key] === b[key])
  );
}

/** The tab's name, with how many sections match while searching. */
function tabLabel(tab: SettingsTab, matches: number | undefined): string {
  return matches === undefined ? tab.label : `${tab.label} (${matches})`;
}

/**
 * The open tab's content; while searching, every tab's, the others hidden,
 * so their sections can be searched too.
 */
function TabPanels({
  tabs,
  activeId,
  renderAll,
  fallback,
}: Readonly<{
  tabs?: SettingsTab[];
  activeId?: string;
  renderAll: boolean;
  fallback: ReactNode;
}>) {
  if (!tabs || activeId === undefined) return <>{fallback}</>;
  const shown = renderAll ? tabs : tabs.filter((tab) => tab.id === activeId);
  return (
    <>
      {shown.map((tab) => (
        <div
          key={tab.id}
          data-settings-tab={tab.id}
          hidden={tab.id !== activeId}
        >
          {tab.content}
        </div>
      ))}
    </>
  );
}

function SettingsShellContent({
  onSave,
  dictionary,
  tabs,
  children,
  footer,
  contentClassName = "p-4",
}: Readonly<SettingsShellContentProps>) {
  const { isDirty, registerSaveAndClose } = useDirtySettings();
  const [selectedTabId, setSelectedTabId] = useState(tabs?.[0]?.id);
  const [search, setSearch] = useState("");
  const query = normalizeSearch(search);
  const content = useRef<HTMLDivElement>(null);
  // The search only shows once the settings have sections to search in.
  const [hasSections, setHasSections] = useState(false);
  const [noResults, setNoResults] = useState(false);
  // While searching: how many sections match in each tab.
  const [tabMatches, setTabMatches] = useState<Record<string, number>>({});
  useEffect(() => {
    registerSaveAndClose(onSave);
    return () => registerSaveAndClose(undefined);
  }, [onSave, registerSaveAndClose]);
  const activeTab = tabs?.find((tab) => tab.id === selectedTabId) ?? tabs?.[0];
  const searching = query !== "";
  // After the sections have filtered themselves (their effects run first).
  // While searching every tab is rendered (the others hidden), so when the
  // open tab has no match and another has, the search moves there.
  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    const sections = sectionsIn(root);
    if (sections.length > 0) setHasSections(true);
    const matches = countMatchesByTab(root);
    setTabMatches((prev) => (sameCounts(prev, matches) ? prev : matches));
    setNoResults(
      searching &&
        sections.length > 0 &&
        sections.every((section) => section.hidden)
    );
    if (!searching || !activeTab || (matches[activeTab.id] ?? 0) > 0) return;
    const other = tabs?.find((tab) => (matches[tab.id] ?? 0) > 0);
    if (other) setSelectedTabId(other.id);
  }, [query, searching, activeTab, tabs, children]);
  const showTabs = Boolean(tabs && activeTab);
  return (
    <div className={PANEL_SURFACE_CLASS}>
      {(hasSections || showTabs) && (
        <div className="shrink-0 space-y-2 border-b border-gray-200 p-3 dark:border-gray-700 dark:bg-gray-700/50">
          {hasSections && (
            // The drawer's own field (Flowbite's TextInput, as Título), with
            // a search icon and, once typed in, a button that clears it.
            <div className="relative">
              <TextInput
                type="search"
                sizing="sm"
                icon={HiOutlineMagnifyingGlass}
                theme={SEARCH_INPUT_THEME}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && search) {
                    // Clears the search instead of closing the drawer.
                    event.stopPropagation();
                    setSearch("");
                  }
                }}
                placeholder={tr(
                  "dashboard.settings.settingsSearchPlaceholder",
                  dictionary
                )}
                aria-label={tr(
                  "dashboard.settings.settingsSearchPlaceholder",
                  dictionary
                )}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label={tr(
                    "dashboard.settings.settingsSearchClear",
                    dictionary
                  )}
                  title={tr(
                    "dashboard.settings.settingsSearchClear",
                    dictionary
                  )}
                  className="absolute inset-y-0 right-1.5 my-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-200 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-600 dark:hover:text-white"
                >
                  <HiXMark className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
          {/* The tabs as the catalogs' Tarjetas / Lista selector, across the drawer. */}
          {tabs && activeTab && (
            <SegmentedControl
              kind="tabs"
              fill
              className="bg-gray-100 dark:bg-gray-900/50"
              label={tr("dashboard.settings.visualization", dictionary)}
              value={activeTab.id}
              onChange={setSelectedTabId}
              options={tabs.map((tab) => ({
                key: tab.id,
                label: tabLabel(
                  tab,
                  searching ? tabMatches[tab.id] : undefined
                ),
                icon: tab.icon,
              }))}
            />
          )}
        </div>
      )}
      <SettingsPanel
        tabsLabel={tr("dashboard.settings.visualization", dictionary)}
        saveLabel={tr("common.save", dictionary)}
        onSave={onSave}
        isDirty={isDirty}
        footer={footer}
        contentClassName={contentClassName}
      >
        <SettingsSearchContext.Provider value={query}>
          <div ref={content}>
            <TabPanels
              tabs={tabs}
              activeId={activeTab?.id}
              renderAll={searching}
              fallback={children}
            />
            {noResults && (
              <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
                {tr("dashboard.settings.settingsSearchEmpty", dictionary)}
              </p>
            )}
          </div>
        </SettingsSearchContext.Provider>
      </SettingsPanel>
    </div>
  );
}
