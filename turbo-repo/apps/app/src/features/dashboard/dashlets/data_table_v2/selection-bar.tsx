"use client";

import { useState } from "react";
import { HiDotsVertical } from "react-icons/hi";
import {
  ContextMenu,
  type ContextMenuItem,
} from "@/features/common/components/context-menu";
import { openLink, TARGET_ICONS, type TableLink } from "./selection-actions";

export interface SelectionBarProps {
  /** The selection's main action, as a button; none without one. */
  readonly primary?: TableLink;
  /** The selection's secondary actions, in the ⋮ menu. */
  readonly menuItems: ContextMenuItem[];
  /** The menu's name for screen readers. */
  readonly menuLabel: string;
  /** The ⋮ button's name. */
  readonly moreLabel: string;
}

/**
 * Beside the table's title while rows are selected: the main action on all
 * of them as a button, and a ⋮ with the others, the same ones a right click on
 * the selection offers. How many are selected is in the table's row count.
 */
export function SelectionBar({
  primary,
  menuItems,
  menuLabel,
  moreLabel,
}: Readonly<SelectionBarProps>) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const PrimaryIcon = primary && TARGET_ICONS[primary.target];
  return (
    <span className="inline-flex items-center gap-1.5">
      {primary && PrimaryIcon && (
        <button
          type="button"
          onClick={() => openLink(primary)}
          className="no-drag inline-flex h-6 items-center gap-1 rounded-full bg-blue-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <PrimaryIcon aria-hidden className="h-3.5 w-3.5" />
          {primary.name}
        </button>
      )}
      {menuItems.length > 0 && (
        <button
          type="button"
          aria-label={moreLabel}
          title={moreLabel}
          aria-haspopup="menu"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setMenu({ x: rect.left, y: rect.bottom + 4 });
          }}
          className="no-drag flex h-6 w-6 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
        >
          <HiDotsVertical aria-hidden className="h-4 w-4" />
        </button>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={menuLabel}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      )}
    </span>
  );
}
