"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { escucharAbrirFiltro, type AvisoFiltro } from "./abrir-filtro";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { DashboardFilterParam } from "@/features/dashboard/types/dashboard.types";
import { TextFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/text-filter-badge";
import { SelectFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/select-filter-badge";
import { DateFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/date-filter-badge";
import { getCategories } from "./parametrized-searchbar";
import { useSymptomNames, toSymptomOptions } from "@/features/symptoms/hooks/use-symptom-names";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { NavParam } from "./navegation_params";
import { reemplazarQuery } from "@/features/layout/services/client-url";
import { FILTER_ANY } from "@/features/layout/services/kanban-default-filters";
import {
  OPERATOR_PARAM,
  parseOperatorFilter,
} from "@/features/symptoms/model/operator-filter";
import {
  storeOperatorFilter,
  useOperatorFilter,
} from "@/features/symptoms/hooks/use-operator-filter";

/** Selector whose options are aggregated from data rather than declared statically. */
const SYMPTOM_NAME_KEY = "symptom_name";

/**
 * What the badge shows as picked. `FILTER_ANY` is the operator asking for every
 * value, so nothing is picked.
 *
 * `guarded` params are written by this bar and normalized on the way in, so a
 * value outside their options can only come from a hand-edited URL: the API
 * ignores it, and the badge must not claim to be filtering by it. Params whose
 * options arrive asynchronously are left alone — there, an unknown value means
 * the options have not loaded yet.
 */
function selectedValues(
  filter: DashboardFilterParam,
  raw: string | null,
  guarded: boolean
): string[] {
  if (!raw || raw === FILTER_ANY) return [];

  const values = raw.split(",").filter(Boolean);
  if (!guarded) return values;

  const allowed = new Set((filter.options ?? []).map((o) => o.value));
  return values.filter((v) => allowed.has(v));
}

interface ParametrizedFilterBarProps {
  readonly dict: I18nRecord;
  readonly navegation_params: NavParam[];
  readonly className?: string;
  /**
   * Los cambios se escriben solo en el navegador (history.replaceState), sin
   * pedir la página al servidor. Para páginas que no leen estos filtros en el
   * servidor (el mapa).
   */
  readonly soloCliente?: boolean;
}

export default function ParametrizedFilterBar({
  dict,
  navegation_params,
  className,
  soloCliente = false,
}: ParametrizedFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const push = useCallback(
    (params: URLSearchParams) => {
      if (soloCliente) {
        reemplazarQuery(params);
        return;
      }
      const qs = params.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname);
    },
    [router, pathname, soloCliente]
  );

  // Un filtro que alguien pidió abrir (ver abrir-filtro.ts); `n` cambia en
  // cada pedido para reabrir aunque sea el mismo.
  const [pedido, setPedido] = useState<{
    key: string;
    aviso?: AvisoFiltro;
    n: number;
  } | null>(null);
  useEffect(
    () =>
      escucharAbrirFiltro((nuevo) =>
        setPedido((p) => (nuevo ? { ...nuevo, n: (p?.n ?? 0) + 1 } : null))
      ),
    []
  );
  const abrirSenal = (key: string) =>
    pedido?.key === key ? pedido.n : undefined;
  const avisoDe = (key: string) =>
    pedido?.key === key ? pedido.aviso : undefined;

  const symptomNames = useSymptomNames();
  // In effect even when the URL does not carry it: the stored choice.
  const operatorFilter = useOperatorFilter();

  const optionsFor = (p: NavParam): DashboardFilterParam["options"] => {
    if (p.param.key === SYMPTOM_NAME_KEY) return toSymptomOptions(symptomNames, dict);
    if (p.param.type === "bool") return getCategories(dict);
    return p.options as DashboardFilterParam["options"];
  };

  const filters: DashboardFilterParam[] = navegation_params.map((p) => {
    const isSelect = p.param.type === "selector" || p.param.type === "bool";
    return {
      key: p.param.key,
      label: p.label,
      type: isSelect ? "select" : (p.param.type as "text" | "date_range"),
      unique: p.unique,
      options: optionsFor(p),
      // Every selector here maps to a single-valued API argument — the RPCs
      // match one exact string, so a comma-joined pair returns nothing. This is
      // what the old CustomSelector offered before the badge bar replaced it.
      single: isSelect,
    };
  });

  const applyText = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      push(params);
    },
    [searchParams, push]
  );

  const applySelect = useCallback(
    (key: string, values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      if (values.length) params.set(key, values.join(","));
      else params.delete(key);
      const operator =
        key === OPERATOR_PARAM ? parseOperatorFilter(values[0]) : undefined;
      if (operator) storeOperatorFilter(operator);
      push(params);
    },
    [searchParams, push]
  );

  const applyDate = useCallback(
    (key: string, from: string, to: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (from) params.set(`${key}_from`, from);
      else params.delete(`${key}_from`);
      if (to) params.set(`${key}_to`, to);
      else params.delete(`${key}_to`);
      push(params);
    },
    [searchParams, push]
  );

  const keysWithDefault = useMemo(
    () =>
      new Set(
        navegation_params.filter((p) => p.defaultValue).map((p) => p.param.key)
      ),
    [navegation_params]
  );

  const clearFilter = useCallback(
    (key: string, type: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (type === "date_range") {
        params.delete(`${key}_from`);
        params.delete(`${key}_to`);
      } else if (keysWithDefault.has(key)) {
        // Dropping it would read as "not chosen yet" and land the default
        // straight back; `all` is the operator saying every value.
        params.set(key, FILTER_ANY);
        if (key === OPERATOR_PARAM) storeOperatorFilter(FILTER_ANY);
      } else {
        params.delete(key);
      }
      push(params);
    },
    [searchParams, push, keysWithDefault]
  );

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className ?? ""}`}>
      {filters.map((f) => {
        if (f.type === "text") {
          return (
            <TextFilterBadge
              key={f.key}
              filter={f}
              value={searchParams.get(f.key) ?? undefined}
              onApply={(v) => applyText(f.key, v)}
              abrirSenal={abrirSenal(f.key)}
              aviso={avisoDe(f.key)}
              onClear={() => clearFilter(f.key, f.type)}
              dictionary={dict}
            />
          );
        }
        if (f.type === "select") {
          const values = selectedValues(
            f,
            f.key === OPERATOR_PARAM ? operatorFilter : searchParams.get(f.key),
            keysWithDefault.has(f.key)
          );
          return (
            <SelectFilterBadge
              key={f.key}
              filter={f}
              values={values}
              onApply={(vals) => applySelect(f.key, vals)}
              onClear={() => clearFilter(f.key, f.type)}
              dictionary={dict}
            />
          );
        }
        if (f.type === "date_range") {
          const fecha = navegation_params.find(
            (p) => p.param.key === f.key
          )?.fecha;
          return (
            <DateFilterBadge
              conHora={fecha?.conHora}
              rangos={fecha?.rangos}
              maxDias={fecha?.maxDias}
              key={f.key}
              filter={f}
              from={searchParams.get(`${f.key}_from`) ?? undefined}
              to={searchParams.get(`${f.key}_to`) ?? undefined}
              onChange={(from, to) => applyDate(f.key, from, to)}
              abrirSenal={abrirSenal(f.key)}
              aviso={avisoDe(f.key)}
              onClear={() => clearFilter(f.key, f.type)}
              dictionary={dict}
            />
          );
        }
        return null;
      })}
    </div>
  );
}
