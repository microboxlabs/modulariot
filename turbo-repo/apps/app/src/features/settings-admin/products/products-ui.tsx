"use client";

import type { ComponentType, ReactNode, SVGProps } from "react";
import { Badge, Button, Label, Spinner } from "flowbite-react";
import { twMerge } from "tailwind-merge";
import { SelectFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/select-filter-badge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useIsPlatformOwner } from "../platform/use-platform-membership";
import { pageCount } from "./products-view";

/** A one-value filter chip, as the other settings lists have. */
export function SingleFilter({
  id,
  label,
  options,
  value,
  onChange,
  rootDict,
}: Readonly<{
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  rootDict: I18nRecord;
}>) {
  return (
    <SelectFilterBadge
      filter={{
        key: id,
        label,
        type: "select",
        single: true,
        options: [...options],
      }}
      values={value ? [value] : []}
      onApply={(values) => onChange(values[0] ?? "")}
      onClear={() => onChange("")}
      dictionary={rootDict}
    />
  );
}

/** A plan's name with its code beside it, muted. */
export function PlanLabel({
  name,
  code,
}: Readonly<{ name: string; code: string }>) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5">
      <span className="truncate">{name}</span>
      {name !== code && (
        <span className="shrink-0 font-mono text-[11px] text-gray-500 dark:text-gray-400">
          {code}
        </span>
      )}
    </span>
  );
}

/** For a `<option>` or a joined list, where markup cannot go. */
export function planText(name: string, code: string): string {
  return name === code ? code : `${name} · ${code}`;
}

export function StateBadge({
  active,
  children,
}: Readonly<{ active: boolean; children: ReactNode }>) {
  return (
    <Badge color={active ? "success" : "gray"} className="w-fit">
      {children}
    </Badge>
  );
}

/** Cards keep a readable width: as many 20rem-or-wider columns as fit, never one stretched across the page. */
export const CARD_GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4";

/** A form field: a short label, the control, then the help or the field's own error. */
export function Field({
  id,
  label,
  help,
  error,
  children,
  className,
}: Readonly<{
  id: string;
  label: string;
  help?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}>) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={id} className="truncate">
        {label}
      </Label>
      {children}
      {error && (
        <p
          id={`${id}-error`}
          className="text-xs text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
      {!error && help && (
        <p
          id={`${id}-help`}
          className="text-xs text-gray-500 dark:text-gray-400"
        >
          {help}
        </p>
      )}
    </div>
  );
}

/** An empty list that says what to do next and offers it. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  actions,
}: Readonly<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  body: string;
  actions?: ReactNode;
}>) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-gray-300 bg-white px-6 py-10 text-center dark:border-gray-600 dark:bg-gray-800">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
        <Icon aria-hidden className="h-5 w-5" />
      </span>
      <div className="max-w-md">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">
          {title}
        </p>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{body}</p>
      </div>
      {actions && (
        <div className="flex flex-wrap justify-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function EmptyCard({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
      {children}
    </div>
  );
}

export function ErrorText({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {children}
    </p>
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-10">
      <Spinner />
    </div>
  );
}

export interface Fact {
  readonly label: string;
  readonly value: ReactNode;
}

export function Facts({
  facts,
  columns = 2,
}: Readonly<{ facts: readonly Fact[]; columns?: 2 | 3 }>) {
  const grid = columns === 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  return (
    <dl className={`grid grid-cols-1 gap-3 ${grid}`}>
      {facts.map((fact) => (
        <div key={fact.label} className="min-w-0">
          <dt className="text-xs text-gray-500 dark:text-gray-400">
            {fact.label}
          </dt>
          <dd className="break-words text-sm text-gray-900 dark:text-white">
            {fact.value ?? "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Panel({
  title,
  actions,
  children,
  className,
}: Readonly<{
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}>) {
  return (
    <section
      className={twMerge(
        "rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800",
        className
      )}
    >
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
            {title}
          </h3>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** "1–50 of 120" with previous and next, for the server-paged lists. */
export function Pager({
  page,
  size,
  total,
  onPage,
  dict,
}: Readonly<{
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
  /** `products.subscribers` subtree. */
  dict: I18nRecord;
}>) {
  // A page past the end (its last rows were filtered out) keeps the pager so the owner can go back.
  if (total <= size && page === 0) return null;
  const pages = pageCount(total, size);
  const from = Math.min(page * size + 1, total);
  const to = Math.min(total, (page + 1) * size);
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-gray-500 dark:text-gray-400">
      <span>
        {tr("pager", dict, {
          from: String(from),
          to: String(to),
          total: String(total),
        })}
      </span>
      <Button
        size="xs"
        color="light"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      >
        {tr("previous", dict)}
      </Button>
      <Button
        size="xs"
        color="light"
        disabled={page + 1 >= pages}
        onClick={() => onPage(page + 1)}
      >
        {tr("next", dict)}
      </Button>
    </div>
  );
}

/** Children for platform owners; the not-owner notice for everyone else. */
export function PlatformOwnerOnly({
  dict,
  children,
}: Readonly<{
  /** `pages.userSettings.products` subtree. */
  dict: I18nRecord;
  children: ReactNode;
}>) {
  const { isPlatformOwner, isLoading } = useIsPlatformOwner();
  if (isLoading) return <Spinner size="md" />;
  if (!isPlatformOwner) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
        <p className="font-medium">{tr("notOwnerTitle", dict)}</p>
        <p className="mt-1">{tr("notOwnerBody", dict)}</p>
      </div>
    );
  }
  return <>{children}</>;
}

/** Today as `YYYY-MM-DD` in UTC. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
