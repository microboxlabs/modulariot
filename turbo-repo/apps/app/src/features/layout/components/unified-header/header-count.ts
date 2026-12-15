/**
 * Look of a count shown right after the header breadcrumb ("25 de 25",
 * "263 visibles"): a compact counter pill, like a tab count. The pill is
 * centred on the crumb row as a shape (h-5 inside the h-7 row), which reads
 * as centred whatever the text size; the text inside has no line-height
 * padding so it centres in the pill.
 */
export const headerCountClass =
  "inline-flex h-5 shrink-0 items-center rounded-full bg-gray-100 px-2 text-[11px] leading-none font-medium tabular-nums text-gray-500 dark:bg-gray-700/70 dark:text-gray-300";
