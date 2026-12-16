"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";
import { useDismiss } from "@/features/common/hooks/use-dismiss";
import { useMenuPlace } from "./base-table/header-filters";

export interface KebabItem {
  readonly label: string;
  readonly icon: ComponentType<{ className?: string }>;
  readonly onClick: () => void;
  /** Takes something away: in red. */
  readonly danger?: boolean;
}

/**
 * A row's or card's menu of actions. It opens in the page's body, so a table
 * shorter than the menu does not cut it off.
 */
export default function KebabMenu({
  label,
  trigger,
  triggerClassName,
  items,
}: Readonly<{
  label: string;
  trigger: React.ReactNode;
  triggerClassName: string;
  items: readonly KebabItem[];
}>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(button, open, close, menu);
  const place = useMenuPlace(button, open);

  const visible = open && Boolean(place);
  useEffect(() => {
    if (visible) {
      menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    }
  }, [visible]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
      button.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const all = [
      ...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []),
    ];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    all[(at + step + all.length) % all.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open &&
        place &&
        createPortal(
          <div className="pointer-events-none fixed z-50" style={place.over}>
            <div
              ref={menu}
              role="menu"
              aria-label={label}
              tabIndex={-1}
              onKeyDown={onKeyDown}
              className={twMerge(
                "pointer-events-auto absolute right-0 w-max min-w-40 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 text-sm text-gray-700 shadow-lg shadow-gray-900/10 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:shadow-black/40",
                place.above ? "bottom-full mb-1" : "top-full mt-1"
              )}
            >
              {items.map(({ label: name, icon: Icon, onClick, danger }) => (
                <button
                  key={name}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    onClick();
                  }}
                  className={twMerge(
                    "flex w-full items-center whitespace-nowrap px-3 py-2 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none dark:hover:bg-gray-600 dark:focus:bg-gray-600",
                    danger &&
                      "text-red-500 hover:bg-red-50 focus:bg-red-50 dark:hover:bg-red-500/10 dark:focus:bg-red-500/10"
                  )}
                >
                  <Icon className="mr-2 h-4 w-4" />
                  {name}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
