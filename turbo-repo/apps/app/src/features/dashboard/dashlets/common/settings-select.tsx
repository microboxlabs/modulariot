"use client";

import type { ReactNode } from "react";
import { Dropdown, DropdownItem } from "flowbite-react";
import { HiCheck, HiChevronDown } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

export interface SettingsSelectOption<V extends string = string> {
  value: V;
  label: ReactNode;
  /** Shown in the closed field instead of `label` (e.g. "≥" for "≥ mayor o igual"). */
  shortLabel?: ReactNode;
  disabled?: boolean;
}

interface SettingsSelectProps<V extends string> {
  value: V;
  options: readonly SettingsSelectOption<V>[];
  onChange: (value: V) => void;
  /** Shown, dimmed, while the value is none of the options. */
  placeholder?: ReactNode;
  /** For a `<Label htmlFor>`; else name the field with `ariaLabel`. */
  id?: string;
  ariaLabel?: string;
  /** Width and layout of the field (e.g. `flex-1`); full width by default. */
  className?: string;
  /** `xs` for fields inside a row's header. */
  size?: "sm" | "xs";
  disabled?: boolean;
}

const TRIGGER_CLASS =
  "flex w-full min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-gray-300 bg-gray-50 text-left text-gray-900 hover:border-gray-400 focus:border-primary-500 focus:ring-1 focus:ring-primary-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-[var(--settings-field-fill,var(--color-gray-700))] dark:text-gray-100 dark:hover:border-gray-500";

const SIZE_CLASS = {
  sm: "h-[2.125rem] px-2.5 text-xs",
  xs: "h-7 px-2 text-xs",
} as const;

/** The chosen option's check, in the space every option keeps for it. */
function SelectedMark({ className }: Readonly<{ className?: string }>) {
  return (
    <HiCheck
      aria-hidden
      className={twMerge(className, "mr-1.5 h-3.5 w-3.5 text-primary-500")}
    />
  );
}

function UnselectedMark({ className }: Readonly<{ className?: string }>) {
  return (
    <span aria-hidden className={twMerge(className, "mr-1.5 h-3.5 w-3.5")} />
  );
}

/**
 * The dashlet settings' select: a field that opens a Flowbite Dropdown below
 * it (the app's menu, not the browser's), listing the options with a check on
 * the chosen one. Arrow keys and typing a letter move through the list.
 */
export function SettingsSelect<V extends string>({
  value,
  options,
  onChange,
  placeholder,
  id,
  ariaLabel,
  className,
  size = "sm",
  disabled = false,
}: Readonly<SettingsSelectProps<V>>) {
  const current = options.find((option) => option.value === value);
  return (
    <div className={twMerge("min-w-0", className)}>
      <Dropdown
        label=""
        placement="bottom-start"
        disabled={disabled}
        className="z-30 max-h-64 overflow-y-auto"
        renderTrigger={() => (
          <button
            type="button"
            id={id}
            aria-label={ariaLabel}
            className={twMerge(TRIGGER_CLASS, SIZE_CLASS[size])}
          >
            <span
              className={twMerge(
                "truncate",
                !current && "text-gray-400 dark:text-gray-500"
              )}
            >
              {current ? (current.shortLabel ?? current.label) : placeholder}
            </span>
            <HiChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-500 dark:text-gray-400" />
          </button>
        )}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <DropdownItem
              key={option.value}
              disabled={option.disabled}
              icon={selected ? SelectedMark : UnselectedMark}
              onClick={() => onChange(option.value)}
              className={twMerge(
                "py-1.5 pr-3 pl-2 text-xs disabled:cursor-not-allowed disabled:opacity-50",
                selected && "font-medium text-gray-900 dark:text-white"
              )}
            >
              {/* A plain string, so typing its first letters finds it. */}
              {option.label}
            </DropdownItem>
          );
        })}
      </Dropdown>
    </div>
  );
}
