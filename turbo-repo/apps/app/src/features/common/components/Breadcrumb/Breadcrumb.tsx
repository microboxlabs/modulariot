"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import Link from "next/link";
import { HiChevronDown, HiHome } from "react-icons/hi";
import { HiCog6Tooth, HiPencil } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";
import { trDynamic } from "@/features/i18n/tr.service";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { useViewportBelow } from "@/features/layout/hooks/use-viewport-below";
import {
  SETTINGS_SECTION_LABEL,
  useOptionalSidebarContext,
} from "@/features/sidebar/context/sidebar-context";

/** Makes a crumb a place to drop dragged items into, while a drag is on. */
export interface CrumbDrop {
  /** The dragged items are over this crumb now. */
  isTarget: boolean;
  onOver: () => void;
  onDrop: () => void;
}

/** One level of the trail. The last one is the current page, so it never leads anywhere. */
export interface Crumb {
  /** Shown as it is, not looked up in the dictionary. */
  label: string;
  /** Where it leads, with the locale and without the base path: `/es/fleet`. */
  href?: string;
  /** Opens the level without leaving the page. Used when there is no `href`. */
  onOpen?: () => void;
  drop?: CrumbDrop;
  /** On the last crumb: clicking it edits the name in place. */
  onRename?: (value: string) => void;
}

export interface BreadcrumbProps {
  /** The levels, top first: a dictionary key for plain text, or a `Crumb`. */
  path: readonly (string | Crumb)[];
  /** Where the string levels are looked up. */
  dict?: I18nRecord;
  rootIcon?: ReactNode;
  /** The trail's name for screen readers. */
  label?: string;
  /** Shows a placeholder while the levels' names load. */
  loading?: boolean;
}

/** First crumb of every settings page's path; it has no page of its own. */
const USER_ROOT_LABEL = "user";

/** Trails longer than this collapse their middle levels into "…". */
const MAX_VISIBLE = 4;

/** Tailwind's md: below it the trail is two short lines, the level above over the page. */
const MD = 768;

const NO_DICT: I18nRecord = {};

/**
 * Crumbs are plain text: ancestors muted, the current one brighter. A capsule
 * shows only on hover, on crumbs you can click; counters are the only pills.
 */
const CAPSULE =
  "inline-flex h-7 min-w-0 max-w-[16rem] items-center gap-1.5 rounded-full px-2 text-sm transition-colors";
const ANCESTOR = "text-gray-500 dark:text-gray-400";
const INTERACTIVE =
  "group cursor-pointer hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-700/60 dark:hover:text-white";
const CURRENT = "text-gray-900 dark:text-gray-100";
const DROP_TARGET =
  "bg-primary-50 ring-1 ring-primary-400 dark:bg-primary-900/40";
/** The root icon sits once, bare, at one size whatever the caller passed. */
const ICON_TILE =
  "flex shrink-0 items-center transition-colors [&>svg]:m-0 [&>svg]:h-4 [&>svg]:w-4";

/** Icon colour: muted on ancestors (lighting up on hover), bright on the current page. */
const ICON_MUTED =
  "text-gray-400 group-hover:text-gray-900 dark:text-gray-500 dark:group-hover:text-white";
const ICON_CURRENT = "text-gray-900 dark:text-gray-100";

/** Below md: the current page's name, across all the room the header has. */
const NARROW_CURRENT =
  "h-5 max-w-full gap-1 rounded px-0 text-[15px] font-medium leading-5";
/** Below md: the level above it, small. */
const NARROW_PARENT =
  "flex h-4 max-w-full min-w-0 items-center gap-0.5 text-xs leading-4";

const MENU_ITEM =
  "block w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm";
const MENU_ACTION =
  "cursor-pointer text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700";

/** Tailwind's lg: SecuredSidebar shows the desktop sidebar from here and the mobile one below. */
const DESKTOP_SIDEBAR_QUERY = "(min-width: 1024px)";

function dropProps(drop: CrumbDrop | undefined) {
  if (!drop) return {};
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      drop.onOver();
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      drop.onDrop();
    },
  };
}

function Separator() {
  return (
    <span
      aria-hidden="true"
      className="select-none text-sm font-light text-gray-300 dark:text-gray-600"
    >
      /
    </span>
  );
}

/** A level that leads somewhere (link or button), or plain text when it doesn't. */
function CrumbAction({
  crumb,
  className,
  actionClassName,
  onDone,
  children,
}: Readonly<{
  crumb: Crumb;
  className: string;
  /** Added when the level can be clicked. */
  actionClassName: string;
  onDone?: () => void;
  children: ReactNode;
}>) {
  const classes = twMerge(
    className,
    (crumb.href || crumb.onOpen) && actionClassName,
    crumb.drop?.isTarget && DROP_TARGET
  );
  if (crumb.href) {
    return (
      <Link
        href={crumb.href}
        title={crumb.label}
        onClick={onDone}
        className={classes}
        {...dropProps(crumb.drop)}
      >
        {children}
      </Link>
    );
  }
  if (crumb.onOpen) {
    return (
      <button
        type="button"
        title={crumb.label}
        onClick={() => {
          crumb.onOpen?.();
          onDone?.();
        }}
        className={classes}
        {...dropProps(crumb.drop)}
      >
        {children}
      </button>
    );
  }
  return (
    <span title={crumb.label} className={classes} {...dropProps(crumb.drop)}>
      {children}
    </span>
  );
}

/**
 * The "…" of a collapsed trail: a small menu with the hidden levels. It also
 * opens while items are dragged over it, so they can be dropped on those.
 * With `parent` the button reads as that level instead of "…".
 */
function CollapsedCrumbs({
  items,
  parent,
}: Readonly<{
  items: readonly { key: string; crumb: Crumb }[];
  parent?: string;
}>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const acceptsDrop = items.some(({ crumb }) => crumb.drop);
  const [dragOpen, setDragOpen] = useState(false);
  useEffect(() => {
    if (!acceptsDrop) setDragOpen(false);
  }, [acceptsDrop]);
  const isOpen = open || (acceptsDrop && dragOpen);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <span
      className={parent ? "relative min-w-0" : "relative"}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onDragEnter={() => setDragOpen(true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={items.map(({ crumb }) => crumb.label).join(" / ")}
        aria-expanded={isOpen}
        onClick={() => setOpen((v) => !v)}
        className={
          parent
            ? // The area above it is part of the button, to be easy to tap.
              `${NARROW_PARENT} ${ANCESTOR} relative cursor-pointer before:absolute before:-inset-x-2 before:-top-3 before:bottom-0`
            : `${CAPSULE} ${ANCESTOR} ${INTERACTIVE}`
        }
      >
        {parent ? (
          <>
            <span className="truncate">{parent}</span>
            <HiChevronDown aria-hidden className="h-3 w-3 shrink-0" />
          </>
        ) : (
          "…"
        )}
      </button>
      {isOpen && (
        <ul className="absolute left-0 top-full z-40 max-w-64 min-w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
          {items.map(({ key, crumb }) => (
            <li key={key}>
              <CrumbAction
                crumb={crumb}
                className={`${MENU_ITEM} ${ANCESTOR}`}
                actionClassName={MENU_ACTION}
                onDone={close}
              >
                {crumb.label}
              </CrumbAction>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** The current page's name, which turns into a text field when clicked. */
function RenamableCrumb({
  value: saved,
  renameLabel,
  icon,
  onRename,
  className,
}: Readonly<{
  value: string;
  renameLabel: string;
  icon?: ReactNode;
  onRename: (value: string) => void;
  className?: string;
}>) {
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(saved);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) setValue(saved);
  }, [saved, isEditing]);

  useEffect(() => {
    if (isEditing) inputRef.current?.select();
  }, [isEditing]);

  const commitEdit = useCallback(() => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== saved) {
      onRename(trimmed);
    } else {
      setValue(saved);
    }
    setIsEditing(false);
  }, [value, saved, onRename]);

  const cancelEdit = useCallback(() => {
    setValue(saved);
    setIsEditing(false);
  }, [saved]);

  if (isEditing) {
    return (
      <span
        className={twMerge(
          CAPSULE,
          CURRENT,
          className,
          "ring-1 ring-blue-500/70"
        )}
      >
        {icon}
        <input
          ref={inputRef}
          autoFocus
          aria-label={renameLabel}
          value={value}
          size={Math.max(value.length, 1)}
          onChange={(e) => setValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitEdit();
            else if (e.key === "Escape") cancelEdit();
          }}
          className="max-w-full min-w-[4ch] border-0 bg-transparent p-0 text-sm text-gray-900 outline-none focus:ring-0 dark:text-white"
        />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setIsEditing(true)}
      aria-label={renameLabel}
      title={renameLabel}
      className={twMerge(
        "group",
        CAPSULE,
        CURRENT,
        "cursor-text hover:bg-gray-100 dark:hover:bg-gray-700/60",
        className
      )}
    >
      {icon}
      <span className="truncate">{saved}</span>
      <HiPencil className="h-3.5 w-3.5 shrink-0 text-gray-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:text-gray-400" />
    </button>
  );
}

/**
 * The trail below md, in two lines so the page's name has the header's whole
 * width: the level above, small, and the page under it. The level above opens
 * a menu with all of them when any leads somewhere, and is plain text if not.
 */
function NarrowTrail({
  crumbs,
  keys,
  label,
  renameLabel,
}: Readonly<{
  crumbs: readonly Crumb[];
  keys: readonly string[];
  label: string;
  renameLabel: string;
}>) {
  const current = crumbs.at(-1);
  const above = crumbs.slice(0, -1);
  const parent = above.at(-1);
  if (!current) return null;
  return (
    <nav aria-label={label} className="min-w-0 flex-1">
      <ol className="flex min-w-0 flex-col">
        {parent && (
          <li className="flex min-w-0">
            {above.some((crumb) => crumb.href || crumb.onOpen) ? (
              <CollapsedCrumbs
                parent={parent.label}
                items={above.map((crumb, i) => ({ key: keys[i], crumb }))}
              />
            ) : (
              <span className={`${NARROW_PARENT} ${ANCESTOR}`}>
                <span className="truncate">{parent.label}</span>
              </span>
            )}
          </li>
        )}
        <li className="flex min-w-0">
          {current.onRename ? (
            <RenamableCrumb
              value={current.label}
              renameLabel={renameLabel}
              onRename={current.onRename}
              className={NARROW_CURRENT}
            />
          ) : (
            <span
              aria-current="page"
              title={current.label}
              className={twMerge(CAPSULE, CURRENT, NARROW_CURRENT)}
            >
              <span className="truncate">{current.label}</span>
            </span>
          )}
        </li>
      </ol>
    </nav>
  );
}

/**
 * The app's one breadcrumb. Pages don't render it: they describe their levels
 * to `SectionHeader` (or `SettingsPageShell`) and the main header draws it.
 * A trail that needs something new gets it here, not in a component of its own.
 */
export function Breadcrumb({
  path,
  dict = NO_DICT,
  rootIcon,
  label = "Breadcrumb",
  loading = false,
}: Readonly<BreadcrumbProps>) {
  const sidebar = useOptionalSidebarContext();
  const isNarrow = useViewportBelow(MD);

  if (loading) {
    return (
      <div className="h-7 w-48 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
    );
  }

  // "Usuario › Ajustes › …" starts on a level with no page: settings trails
  // begin at Ajustes, under the gear.
  const isSettingsTrail =
    path[0] === USER_ROOT_LABEL && path[1] === SETTINGS_SECTION_LABEL;
  const levels = isSettingsTrail ? path.slice(1) : path;
  // "Ajustes" has no page of its own: it opens the Ajustes menu, like the gear.
  const openSettings =
    sidebar &&
    (() => {
      // Below lg the desktop sidebar is hidden: open the mobile one on Ajustes.
      if (globalThis.matchMedia?.(DESKTOP_SIDEBAR_QUERY).matches) {
        sidebar.desktop.setActiveSection(SETTINGS_SECTION_LABEL);
      } else {
        sidebar.mobile.openSection(SETTINGS_SECTION_LABEL);
      }
    });
  const crumbs = levels.map((level): Crumb => {
    if (typeof level !== "string") return level;
    const label = trDynamic(level, dict);
    return level === SETTINGS_SECTION_LABEL && openSettings
      ? { label, onOpen: openSettings }
      : { label };
  });
  const lastIndex = crumbs.length - 1;
  // The path down to each level: stable and unique, unlike the array index
  // (see typescript:S6479).
  const keys = crumbs.map((_, i) =>
    crumbs
      .slice(0, i + 1)
      .map((crumb) => crumb.label)
      .join("/")
  );

  if (isNarrow) {
    return (
      <NarrowTrail
        crumbs={crumbs}
        keys={keys}
        label={label}
        renameLabel={trDynamic("renameDashboard", dict)}
      />
    );
  }

  // Long trails keep the first crumb and the last two; the middle collapses
  // into "…" (-1), which lists the hidden levels.
  const indices = crumbs.map((_, i) => i);
  let hidden: number[] = [];
  let visible = indices;
  if (indices.length > MAX_VISIBLE) {
    hidden = indices.slice(1, -2);
    visible = [0, -1, ...indices.slice(-2)];
  }

  const renderCrumb = (index: number) => {
    const crumb = crumbs[index];
    const isLast = index === lastIndex;
    // On the current page the icon takes the crumb's own (bright) colour.
    const icon = index === visible[0] && (
      <span className={`${ICON_TILE} ${isLast ? ICON_CURRENT : ICON_MUTED}`}>
        {rootIcon ?? (isSettingsTrail ? <HiCog6Tooth /> : <HiHome />)}
      </span>
    );
    const text = <span className="truncate">{crumb.label}</span>;

    if (isLast && crumb.onRename) {
      return (
        <RenamableCrumb
          value={crumb.label}
          renameLabel={trDynamic("renameDashboard", dict)}
          icon={icon}
          onRename={crumb.onRename}
        />
      );
    }

    if (isLast) {
      return (
        <span
          aria-current="page"
          title={crumb.label}
          className={`${CAPSULE} ${CURRENT}`}
        >
          {icon}
          {text}
        </span>
      );
    }

    return (
      <CrumbAction
        crumb={crumb}
        className={`${CAPSULE} ${ANCESTOR}`}
        actionClassName={INTERACTIVE}
      >
        {icon}
        {text}
      </CrumbAction>
    );
  };

  return (
    <nav aria-label={label} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1">
        {visible.map((index, position) => (
          <li
            key={index === -1 ? "…" : keys[index]}
            className={`flex items-center gap-1 ${index === -1 ? "shrink-0" : "min-w-0"}`}
          >
            {position > 0 && <Separator />}
            {index === -1 ? (
              <CollapsedCrumbs
                items={hidden.map((i) => ({ key: keys[i], crumb: crumbs[i] }))}
              />
            ) : (
              renderCrumb(index)
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
