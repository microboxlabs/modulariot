"use client";

/**
 * Layout pieces every dashlet's settings drawer shares, so the tabs read as
 * one design system:
 *
 * - `SettingsSections`: the tab's content as full-width collapsible sections
 *   (ExpandableSection), edge to edge.
 * - `FieldRow`: one setting, its name on the left and its control on the right.
 * - `SettingsList`: a bordered list under a small header with its count, one
 *   item per row and a dashed button that adds one (as the dashboards'
 *   permissions list).
 * - `SETTINGS_WELL_CLASS`: the fields' fill, for controls that are not inputs
 *   (segmented controls, swatches), so they sit in the drawer as the inputs do.
 */
import type { ReactNode } from "react";
import { ToggleSwitch } from "flowbite-react";
import { HiPlus } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

/** The fields' fill: a well cut into what holds it. */
export const SETTINGS_WELL_CLASS = "bg-gray-50 dark:bg-gray-900/50";

/** Color swatches as tall as the small fields beside them, in a well. */
export const SETTINGS_SWATCH_CLASS =
  "h-8 w-8 shrink-0 bg-gray-50 dark:bg-gray-900/50";

/** The list element's look, for lists that render their own (sortable). */
export const SETTINGS_LIST_ITEMS_CLASS =
  "divide-y divide-gray-200 dark:divide-gray-700";

/**
 * The drawer's fields look, for any part of the settings (the whole panel, or
 * a picker floating outside it): the fields' one solid fill and their text.
 * Literal class strings: Tailwind only finds whole names in the source.
 */
export const SETTINGS_FIELDS_SURFACE_CLASS = [
  "miot-settings-drawer",
  // One solid fill (globals.css), so a field nested in a card is no darker
  // than one directly in a section.
  "dark:[&_input:not([type=checkbox]):not([type=radio])]:bg-(--settings-field-fill)!",
  "dark:[&_textarea]:bg-(--settings-field-fill)!",
  "dark:[&_select]:bg-(--settings-field-fill)!",
  // Every field's text is the drawer's, except a {{template}} field's: its
  // text is green when valid and red when not (globals.css, data-validation).
  "dark:[&_input:not([type=checkbox]):not([type=radio]):not([data-validation=valid]):not([data-validation=invalid])]:text-gray-100!",
  "dark:[&_textarea:not([data-validation=valid]):not([data-validation=invalid])]:text-gray-100!",
  "dark:[&_input::placeholder]:text-gray-400!",
  "dark:[&_textarea::placeholder]:text-gray-400!",
].join(" ");

/** The small gray text of a setting's name or a hint. */
export const SETTINGS_LABEL_CLASS = "text-xs text-gray-500 dark:text-gray-400";

/**
 * A tab's sections, from edge to edge of the drawer: cancels the content's
 * top padding so the first section's header meets the tab selector's line.
 * Anything after it (more sections) follows on.
 */
export function SettingsSections({
  children,
}: Readonly<{ children: ReactNode }>) {
  return <div className="-mt-4">{children}</div>;
}

/** One setting: its name on the left, its control on the right. */
export function FieldRow({
  label,
  htmlFor,
  children,
}: Readonly<{ label: string; htmlFor?: string; children: ReactNode }>) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={SETTINGS_LABEL_CLASS}>
          {label}
        </label>
      ) : (
        <span className={SETTINGS_LABEL_CLASS}>{label}</span>
      )}
      {children}
    </div>
  );
}

/**
 * A setting set by a small control (a swatch, an icon): its name on the left
 * and the control at the row's end, using the whole width.
 */
export function InlineRow({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className={`min-w-0 flex-1 truncate ${SETTINGS_LABEL_CLASS}`}>
        {label}
      </span>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/**
 * A choice among a few fixed options (a segmented control, passed as
 * children) with what the chosen one does under it.
 */
export function ChoiceField({
  label,
  description,
  children,
}: Readonly<{ label?: string; description?: string; children: ReactNode }>) {
  return (
    <div className="space-y-1.5">
      {label && (
        <span className={`block ${SETTINGS_LABEL_CLASS}`}>{label}</span>
      )}
      {children}
      {description && <p className={SETTINGS_LABEL_CLASS}>{description}</p>}
    </div>
  );
}

/**
 * An optional part of the dashlet (its icon, a background, a link): the
 * switch that turns it on, its name, and at the end the controls that set it
 * (a picker, a swatch, a field), dimmed while it is off.
 */
export function OptionRow({
  label,
  checked,
  onCheckedChange,
  grow = false,
  description,
  children,
}: Readonly<{
  label: string;
  /** A line under the name: what turning it on does. */
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The controls take the rest of the row (e.g. a text field). */
  grow?: boolean;
  children?: ReactNode;
}>) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      <div className={grow ? "shrink-0" : "min-w-0 flex-1"}>
        <ToggleSwitch
          checked={checked}
          onChange={onCheckedChange}
          sizing="sm"
          label={label}
          className="max-w-full"
          theme={{
            root: {
              label: "ml-2 min-w-0 truncate text-xs font-normal text-gray-700 dark:text-gray-300",
            },
          }}
        />
        {description && (
          <p className="ml-13 text-xs text-gray-500 dark:text-gray-400">
            {description}
          </p>
        )}
      </div>
      {children && (
        <div
          inert={!checked}
          className={twMerge(
            "flex items-center justify-end gap-2",
            grow && "min-w-0 flex-1",
            !checked && "opacity-40"
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface SettingsListProps {
  /** The header's name; the count is added after it. */
  title: string;
  /** Beside the header, e.g. a HelpTooltip explaining the list. */
  help?: ReactNode;
  count: number;
  /** The items, each an `<li>`. */
  children: ReactNode;
  /**
   * The children are the list element itself (e.g. a sortable `<ul>`), not
   * its items.
   */
  unwrapped?: boolean;
  /** With both, a dashed button closing the list adds an item. */
  addLabel?: string;
  onAdd?: () => void;
}

export function SettingsList({
  title,
  count,
  children,
  addLabel,
  onAdd,
  unwrapped = false,
  help,
}: Readonly<SettingsListProps>) {
  const heading = `${title} (${count})`;
  return (
    <section
      aria-label={heading}
      className="rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800/50"
    >
      <h4 className="flex items-center gap-1.5 rounded-t-lg border-b border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold uppercase text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
        {heading}
        {help && <span className="flex font-normal normal-case">{help}</span>}
      </h4>
      {count > 0 &&
        (unwrapped ? (
          children
        ) : (
          <ul className={SETTINGS_LIST_ITEMS_CLASS}>{children}</ul>
        ))}
      {addLabel && onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-b-lg border-t border-dashed border-gray-300 py-2 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700/50 dark:hover:text-white"
        >
          <HiPlus className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      )}
    </section>
  );
}
