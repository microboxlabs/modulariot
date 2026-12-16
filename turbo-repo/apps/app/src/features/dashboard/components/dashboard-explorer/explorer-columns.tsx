"use client";

/**
 * The list's header row: the column names, with a filter in the Name, Tags,
 * Created and Star headers. Every column always shows. The filters and the
 * look are the app's base table's.
 */
import type { ReactNode } from "react";
import {
  HiOutlineCalendar,
  HiOutlineSearch,
  HiPlus,
  HiOutlineStar,
  HiStar,
} from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import { Badge } from "flowbite-react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  DateFilter,
  OptionsFilter,
  SearchFilter,
  SortButton as HeaderSortButton,
  type SortDirection,
} from "@/features/common/components/base-table/header-filters";
import {
  CAPSULE_ACTIVE_CLASS,
  CAPSULE_CLASS,
  CELL_INSET_CLASS,
  TABLE_FRAME_CLASS,
  TABLE_HEADER_CLASS,
} from "@/features/common/components/base-table/table-styles";
import type {
  ExplorerFacets,
  ExplorerSort,
  ExplorerSortKey,
} from "./explorer-tree.types";
import { nextSort } from "./explorer-tree";
import SelectBox from "@/features/common/components/select-box";

/** The table's frame, scrolling inside the page. */
export const LIST_FRAME_CLASS = `min-h-0 flex-1 overflow-y-auto ${TABLE_FRAME_CLASS}`;

/** Widths shared by the header and every row, so the columns line up. */
export const COLUMN_CLASSES = {
  tags: "hidden w-56 shrink-0 md:flex",
  created: "hidden w-32 shrink-0 items-center sm:flex",
  star: "flex w-10 shrink-0 justify-center",
} as const;

export { CAPSULE_ACTIVE_CLASS, CAPSULE_CLASS, CELL_INSET_CLASS };

/** The list's Tags header. */
export function TagFilter({
  t,
  tags,
  facets,
  onFacetsChange,
}: Readonly<{
  t: (key: string) => string;
  tags: readonly string[];
  facets: ExplorerFacets;
  onFacetsChange: (next: ExplorerFacets) => void;
}>) {
  return (
    <OptionsFilter
      label={t("columns.tags")}
      labels={{
        filter: t("columns.filterTags"),
        clear: t("columns.clearFilter"),
        noOptions: t("columns.noTags"),
      }}
      options={tags}
      selected={facets.tags}
      onChange={(next) => onFacetsChange({ ...facets, tags: next })}
    />
  );
}

/** The header's select-all box: none, some or all of the rows selected. */
export interface SelectAllState {
  state: "none" | "some" | "all";
  onToggle: () => void;
}

/** The Name header, which is also the search. It fills the column, like the other filters. */
export function NameSearch({
  t,
  placeholder,
  ...search
}: Readonly<{
  t: (key: string) => string;
  value: string;
  onChange: (value: string) => void;
  /** "Name" when absent, as the list's header reads. */
  placeholder?: string;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
}>) {
  return (
    <SearchFilter
      {...search}
      placeholder={placeholder ?? t("name")}
      labels={{ search: t("nameSearch"), clear: t("clearSearch") }}
    />
  );
}

/** The sort labels' keys, by key and state. */
const SORT_LABELS: Record<ExplorerSortKey, Record<SortDirection, string>> = {
  name: {
    off: "cards.sortByName",
    asc: "cards.sortedNameAsc",
    desc: "cards.sortedNameDesc",
  },
  created: {
    off: "cards.sortByCreated",
    asc: "cards.sortedCreatedAsc",
    desc: "cards.sortedCreatedDesc",
  },
};

/** The small arrow inside a filter, on its left, that orders the cards by it. */
export function SortButton({
  t,
  sortKey,
  sort,
  onSortChange,
}: Readonly<{
  t: (key: string) => string;
  sortKey: ExplorerSortKey;
  sort: ExplorerSort | null;
  onSortChange: (next: ExplorerSort | null) => void;
}>) {
  const direction = sort?.key === sortKey ? sort.direction : "off";
  return (
    <HeaderSortButton
      label={t(SORT_LABELS[sortKey][direction])}
      direction={direction}
      onClick={() => onSortChange(nextSort(sort, sortKey))}
    />
  );
}

/** A filter's capsule while the list loads, so nothing moves after. */
function CapsulePlaceholder({
  label,
  icon: Icon,
}: Readonly<{ label: string; icon: typeof HiOutlineSearch }>) {
  return (
    <span
      className={twMerge(
        CAPSULE_CLASS,
        "flex w-full items-center justify-between pl-3 pr-2.5 hover:border-gray-300 dark:hover:border-gray-600"
      )}
    >
      <span className="truncate">{label}</span>
      <Icon
        aria-hidden
        className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400"
      />
    </span>
  );
}

/** The Created header, which is also a filter by creation date. */
export function CreatedFilter({
  t,
  facets,
  onFacetsChange,
  ...picker
}: Readonly<{
  t: (key: string) => string;
  /** The page's language, for the chosen range's dates. */
  lang?: string;
  /** The whole dictionary, for the picker's own words. */
  dictionary: I18nRecord;
  facets: ExplorerFacets;
  onFacetsChange: (next: ExplorerFacets) => void;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
}>) {
  return (
    <DateFilter
      {...picker}
      label={t("columns.created")}
      labels={{
        filter: t("columns.filterCreated"),
        clear: t("columns.clearCreated"),
      }}
      range={facets.created}
      onChange={(created) => onFacetsChange({ ...facets, created })}
    />
  );
}

interface ExplorerHeaderProps {
  t: (key: string) => string;
  /** Absent while the list loads: an empty slot keeps "Name" in place. */
  selectAll?: SelectAllState;
  /** The Name header doubles as the search by name; absent while loading. */
  search?: { value: string; onChange: (value: string) => void };
  /** Every tag in the list, for the Tags filter. */
  tags: readonly string[];
  facets: ExplorerFacets;
  onFacetsChange: (next: ExplorerFacets) => void;
  /**
   * The whole dictionary, for the Created column's date picker; absent while
   * loading, when the header is inert.
   */
  pickerDictionary?: I18nRecord;
  /** The page's language, for the Created filter's range. */
  lang?: string;
  /** The rows' order, from the arrows inside Name and Created; absent while loading. */
  sorting?: {
    sort: ExplorerSort | null;
    onSortChange: (next: ExplorerSort | null) => void;
  };
}

export function ExplorerHeader({
  t,
  selectAll,
  search,
  pickerDictionary,
  tags,
  facets,
  onFacetsChange,
  sorting,
  lang,
}: Readonly<ExplorerHeaderProps>) {
  const sortButton = (sortKey: ExplorerSortKey) =>
    sorting && (
      <SortButton
        t={t}
        sortKey={sortKey}
        sort={sorting.sort}
        onSortChange={sorting.onSortChange}
      />
    );
  const StarIcon = facets.starredOnly ? HiStar : HiOutlineStar;
  return (
    <div
      className={twMerge(
        TABLE_HEADER_CLASS,
        "sticky top-0 z-10 flex h-10 items-center gap-3 px-3"
      )}
    >
      {selectAll ? (
        <span data-keep-selection className="flex">
          <SelectBox
            checked={
              selectAll.state === "some" ? "mixed" : selectAll.state === "all"
            }
            label={t("columns.selectAll")}
            onToggle={selectAll.onToggle}
          />
        </span>
      ) : (
        <span className="w-4 shrink-0" />
      )}
      {search ? (
        <NameSearch
          t={t}
          value={search.value}
          onChange={search.onChange}
          leading={sortButton("name")}
        />
      ) : (
        <div className="flex min-w-0 flex-1 items-center">
          <CapsulePlaceholder label={t("name")} icon={HiOutlineSearch} />
        </div>
      )}
      <div className={COLUMN_CLASSES.tags}>
        <TagFilter
          t={t}
          tags={tags}
          facets={facets}
          onFacetsChange={onFacetsChange}
        />
      </div>
      <div className={COLUMN_CLASSES.created}>
        {pickerDictionary ? (
          <CreatedFilter
            t={t}
            dictionary={pickerDictionary}
            facets={facets}
            onFacetsChange={onFacetsChange}
            lang={lang}
            leading={sortButton("created")}
          />
        ) : (
          <CapsulePlaceholder
            label={t("columns.created")}
            icon={HiOutlineCalendar}
          />
        )}
      </div>
      <div className={COLUMN_CLASSES.star}>
        <button
          type="button"
          aria-pressed={facets.starredOnly}
          aria-label={t("columns.starredOnly")}
          title={t("columns.starredOnly")}
          onClick={() =>
            onFacetsChange({ ...facets, starredOnly: !facets.starredOnly })
          }
          className={twMerge(
            "flex h-7 w-7 items-center justify-center rounded hover:bg-gray-200 dark:hover:bg-gray-700",
            facets.starredOnly ? "text-amber-500" : "text-gray-500"
          )}
        >
          <StarIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Beside a dashboard's name while it is new. Hidden from screen readers so
 * the link keeps the dashboard's name; the Created column says the same.
 */
export function NewBadge({ label }: Readonly<{ label: string }>) {
  return (
    <span
      aria-hidden
      className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
    >
      {label}
    </span>
  );
}

/**
 * In a folder's Tags cell, so the row's columns are not left empty: the
 * app's gray badge, as on the other pages' neutral labels.
 * Hidden from screen readers: the row already says it is a folder.
 */
export function FolderBadge({ label }: Readonly<{ label: string }>) {
  return (
    <Badge aria-hidden color="gray" size="xs" className="shrink-0">
      {label}
    </Badge>
  );
}

/**
 * A dashboard's tags, as a button that edits them. While the row or card is
 * hovered (or the button focused) a small "+" grows in at the start of the
 * list, taking no room until then; without tags, "Add tag" comes with it.
 * Kept apart from the row's own clicks and keys.
 */
export function TagsButton({
  tags,
  label,
  addLabel,
  onEdit,
  className,
}: Readonly<{
  tags: readonly string[];
  /** 'Edit tags of "Fleet"', for screen readers and the tooltip. */
  label: string;
  addLabel: string;
  onEdit: () => void;
  className?: string;
}>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      draggable={false}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onEdit();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className={twMerge(
        "-mx-1 flex min-w-0 max-w-full cursor-pointer items-center rounded-md px-1 py-0.5 transition-colors hover:bg-gray-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-gray-700",
        className
      )}
    >
      <span
        aria-hidden
        className="flex h-5 w-0 shrink-0 scale-0 items-center justify-center overflow-hidden rounded border-0 border-gray-300 bg-white text-gray-500 opacity-0 transition-all duration-200 ease-out group-focus-within:mr-1.5 group-focus-within:w-5 group-focus-within:scale-100 group-focus-within:border group-focus-within:opacity-100 group-hover:mr-1.5 group-hover:w-5 group-hover:scale-100 group-hover:border group-hover:opacity-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      >
        <HiPlus className="h-3 w-3" />
      </span>
      {tags.length > 0 ? (
        <TagChips tags={tags} />
      ) : (
        <span className="whitespace-nowrap text-xs text-gray-500 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 dark:text-gray-400">
          {addLabel}
        </span>
      )}
    </button>
  );
}

/** A dashboard's tags as small chips; the ones that do not fit are counted. */
export function TagChips({ tags }: Readonly<{ tags: readonly string[] }>) {
  const shown = tags.slice(0, 3);
  const rest = tags.length - shown.length;
  return (
    <div className="flex min-w-0 items-center gap-1 overflow-hidden">
      {shown.map((tag) => (
        <span
          key={tag}
          className="truncate rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200"
        >
          {tag}
        </span>
      ))}
      {rest > 0 && (
        <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
          +{rest}
        </span>
      )}
    </div>
  );
}
