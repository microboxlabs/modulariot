"use client";

import { createContext, useContext } from "react";

/**
 * What is typed in the settings drawer's search, already normalized; empty
 * when nothing is. ExpandableSection reads it to show only the settings that
 * match.
 */
export const SettingsSearchContext = createContext("");

export function useSettingsSearch(): string {
  return useContext(SettingsSearchContext);
}

/** Lowercase and without accents, so "Leyenda" matches "leyénda". */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * The words a setting is known by: its labels, and the aria-label and title
 * of its controls. Falls back to its text when it has none of them.
 */
function settingWords(element: Element): string {
  const named = element.querySelectorAll("label, [aria-label], [title]");
  const words = [element, ...named].flatMap((el) => [
    el.tagName === "LABEL" ? el.textContent ?? "" : "",
    el.getAttribute("aria-label") ?? "",
    el.getAttribute("title") ?? "",
  ]);
  const joined = words.join(" ").trim();
  return joined || (element.textContent ?? "");
}

/**
 * Hides the settings in `body` (its direct children) that do not match
 * `query`, and shows them all again when it is empty or `showAll`.
 * Returns how many are shown.
 */
export function filterSettings(
  body: HTMLElement,
  query: string,
  showAll: boolean
): number {
  let shown = 0;
  for (const child of Array.from(body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const match =
      !query || showAll || normalizeSearch(settingWords(child)).includes(query);
    // Only undo what the search hid, never a setting hidden on purpose.
    if (!match) {
      child.hidden = true;
      child.dataset.searchHidden = "";
    } else if (child.dataset.searchHidden !== undefined) {
      child.hidden = false;
      delete child.dataset.searchHidden;
    }
    if (match && !child.hidden) shown += 1;
  }
  return shown;
}
