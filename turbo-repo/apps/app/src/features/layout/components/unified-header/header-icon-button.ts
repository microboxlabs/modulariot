/**
 * Shared look for the square icon buttons in the header's system actions
 * (harness chat toggle, notification bell, day/night toggle). A class string
 * rather than a component because the day/night toggle is Flowbite's
 * DarkThemeToggle, which only accepts a className/theme. Only the border
 * reacts to hover; no background change and no click ring.
 */
export const headerIconButtonClass =
  "relative flex h-9 w-9 cursor-pointer select-none items-center justify-center rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500 transition-all duration-300 hover:border-gray-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:border-gray-600 dark:focus-visible:outline-blue-400";

/** Pressed/on state (harness chat open), layered over headerIconButtonClass
 * with twMerge: orange gradient, white icon. */
export const headerIconButtonActiveClass =
  "border-transparent bg-linear-to-br from-[rgb(241,179,0)] to-[rgb(209,137,0)] text-white hover:border-transparent hover:brightness-105 dark:border-transparent dark:text-white dark:hover:border-transparent";
