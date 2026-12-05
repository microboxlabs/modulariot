"use client";

import type { ReactNode } from "react";
import { Badge, Button, Spinner } from "flowbite-react";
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
}: Readonly<{ title?: ReactNode; actions?: ReactNode; children: ReactNode }>) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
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
