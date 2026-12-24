"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { getNavegationParams } from "./searchbar/navegation_params";
import ParametrizedFilterBar from "./searchbar/parametrized-filter-bar";
import { resolveSection, segmentsOf } from "./resolve-section";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";

export function SectionFilterBar({
  dict,
  symptomsHavePanel = false,
}: {
  readonly dict: I18nRecord;
  /** The symptoms list has these filters in a panel of its own (as cards or as the table). */
  readonly symptomsHavePanel?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const segments = segmentsOf(pathname);
  const finalPath = resolveSection(segments);
  // The symptoms page, as cards or as the table, has these filters in a panel
  // of its own.
  if (finalPath === "symptoms" && symptomsHavePanel) {
    return null;
  }
  const parentPath = segments.at(-2);
  const allNavParams = getNavegationParams(dict, searchParams.size);

  if (
    parentPath &&
    parentPath in allNavParams &&
    !allNavParams[parentPath as keyof typeof allNavParams]
  ) {
    return null;
  }

  if (!finalPath || !(finalPath in allNavParams)) return null;

  const navParams = allNavParams[finalPath as keyof typeof allNavParams];
  if (!navParams || navParams.length === 0) return null;

  return (
    // Bottom row of the unified header — inherits the header's background;
    // the header's own border-b closes it off.
    <div className="flex min-h-12 w-full shrink-0 flex-col justify-center border-b border-gray-200 px-2 py-2 dark:border-gray-700">
      <ParametrizedFilterBar
        dict={dict}
        navegation_params={navParams}
        // el mapa no lee estos filtros en el servidor: se escriben al instante
        soloCliente={finalPath === "geographic-view"}
      />
    </div>
  );
}
