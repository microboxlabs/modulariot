/**
 * The look of the dashboards' list, shared by every table: a bordered box with
 * a lighter header over the rows.
 */

/**
 * The bordered box around the header row and the list. In light mode the
 * list sits a shade darker than the header above it, as something inside it.
 */
export const TABLE_FRAME_CLASS =
  "rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/40";

/**
 * The list's own colour over any background: in dark mode its 40% gray-800 over
 * the page's gray-900, mixed, since what is behind may be another colour.
 */
export const TABLE_BACKGROUND_CLASS =
  "bg-gray-50 dark:bg-[color-mix(in_oklab,var(--color-gray-800)_40%,var(--color-gray-900))]";

/** The header row, lighter than the rows that scroll under it. */
export const TABLE_HEADER_CLASS =
  "border-b border-gray-200 bg-white text-sm font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300";

/**
 * A row's text and hover, in every table. The text is light unless a table or
 * a cell sets its own weight (a tag, a badge).
 */
export const TABLE_ROW_CLASS =
  "text-sm font-light text-gray-800 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800/70";

/**
 * Where a cell's value starts inside its column: under the header capsule's
 * label, which sits past the capsule's 1px border and 12px padding, rather
 * than at the column's edge.
 */
export const CELL_INSET_CLASS = "pl-[13px]";

/**
 * The outline every filtering header shares, at rest and in use. It is filled
 * with the list's own colour, since the header behind it is opaque. Its words
 * are a size under the rows', so they sit inside it with room around them.
 */
export const CAPSULE_CLASS = `h-7 rounded-full border border-gray-300 ${TABLE_BACKGROUND_CLASS} text-xs font-normal text-gray-700 transition-colors hover:border-gray-400 dark:border-gray-600 dark:text-gray-200 dark:hover:border-gray-500`;

/**
 * A filter inside a capsule that holds two: no border or ground of its own,
 * as a half of it, blue words while it is filtering.
 */
export const CAPSULE_BARE_CLASS =
  "h-7 rounded-full text-xs font-normal text-gray-700 dark:text-gray-200";
export const CAPSULE_BARE_ACTIVE_CLASS = "text-blue-700 dark:text-blue-300";

/** A filter capsule that is filtering: blue, like a selected chip. */
export const CAPSULE_ACTIVE_CLASS =
  "border-blue-500 bg-blue-50 text-blue-700 hover:border-blue-600 dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-300 dark:hover:border-blue-300";
