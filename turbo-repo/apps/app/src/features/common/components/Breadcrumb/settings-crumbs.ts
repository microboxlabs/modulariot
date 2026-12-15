import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { SETTINGS_SECTION_LABEL } from "@/features/sidebar/context/sidebar-context";
import type { BreadcrumbProps } from "./Breadcrumb";

/**
 * The trail of a page inside a settings section: "Ajustes / Equipo / Ana", with
 * the section as the way back. Until `current` is known (still loading, not
 * found) it ends at the section.
 */
export function settingsCrumbs(
  section: string,
  dict: I18nRecord | undefined,
  href: string,
  current: string | null | undefined
): BreadcrumbProps["path"] {
  const root = ["user", SETTINGS_SECTION_LABEL];
  if (!current) return [...root, section];
  return [
    ...root,
    { label: tr(section, dict ?? {}), href },
    { label: current },
  ];
}
