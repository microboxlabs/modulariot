"use client";

import { Dropdown } from "flowbite-react";
import { HiDotsVertical } from "react-icons/hi";

export function RowMenu({
  children,
  label,
}: Readonly<{ children: React.ReactNode; label: string }>) {
  return (
    <Dropdown
      inline
      arrowIcon={false}
      label=""
      placement="bottom-end"
      className="w-44"
      renderTrigger={() => (
        <button
          type="button"
          aria-label={label}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-600 dark:hover:text-gray-200"
        >
          <HiDotsVertical className="h-4 w-4" />
        </button>
      )}
    >
      {children}
    </Dropdown>
  );
}
