import type { ComponentProps, FC } from "react";
import { HiOutlineExternalLink, HiOutlineArrowRight } from "react-icons/hi";
import { createTemplateEngine } from "@microboxlabs/miot-dashboard-ui/templates";
import type { ContextMenuItem } from "@/features/common/components/context-menu";
import { isSafeActionUrl } from "@/features/dashboard/dashlets/common/action-helpers";
import type { ActionTarget } from "@/features/dashboard/dashlets/common/action-types";

type Row = Record<string, string>;

/** A link the table can follow: its name, where it goes, and how. */
export interface TableLink {
  readonly name: string;
  readonly href: string;
  readonly target: ActionTarget;
}

/**
 * `{{join rows "id"}}` → "T1,T7,T9": one field of every selected row, by a
 * separator (a comma without one). Empty values are left out.
 */
function joinHelper(rows: unknown, field: unknown, ...rest: unknown[]): string {
  if (!Array.isArray(rows) || typeof field !== "string") return "";
  // Handlebars passes its options last; a string before them is the separator.
  const separator = typeof rest[0] === "string" ? rest[0] : ",";
  return rows
    .map((row: unknown) =>
      row !== null && typeof row === "object" && Object.hasOwn(row, field)
        ? (row as Row)[field]
        : undefined
    )
    .filter((value): value is string => value !== undefined && value !== "")
    .join(separator);
}

const engine = createTemplateEngine({ helpers: { join: joinHelper } });

/**
 * A selection action's link, from all the selected rows at once: `rows` are
 * the rows and `count` how many, e.g. `/report?ids={{join rows "id"}}`.
 */
export function selectionLink(template: string, rows: readonly Row[]): string {
  return engine.resolveField(template, { rows, count: rows.length });
}

/** Opens a link here or in a new tab, as the row's own link does. */
export function openLink(link: TableLink): void {
  if (!isSafeActionUrl(link.href)) return;
  if (link.target === "_blank") {
    globalThis.open(link.href, "_blank", "noopener,noreferrer");
  } else {
    globalThis.location.assign(link.href);
  }
}

export const TARGET_ICONS: Record<ActionTarget, FC<ComponentProps<"svg">>> = {
  _blank: HiOutlineExternalLink,
  _self: HiOutlineArrowRight,
};

/** Links as right-click menu entries; unsafe or empty links are left out. */
export function linkMenuItems(
  links: readonly TableLink[],
  keyPrefix: string,
  separated = false
): ContextMenuItem[] {
  return links
    .filter((link) => link.name && isSafeActionUrl(link.href))
    .map((link, index) => ({
      key: `${keyPrefix}-${index}`,
      label: link.name,
      icon: TARGET_ICONS[link.target],
      separated: separated && index === 0,
      onSelect: () => openLink(link),
    }));
}

/** A link the table may follow: named, and to a safe address. */
export function usableLink(link: TableLink): boolean {
  return Boolean(link.name) && isSafeActionUrl(link.href);
}
