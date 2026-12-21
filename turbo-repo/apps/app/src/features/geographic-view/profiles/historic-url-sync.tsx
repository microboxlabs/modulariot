"use client";

// Histórico desde la barra de filtros: la patente (licensePlate) y el rango
// (date_range_from / date_range_to) viven en la URL. Con los dos puestos el
// mapa pasa solo a Histórico y busca; un enlace con ellos hace lo mismo.
// Al salir de Histórico se quita el rango, para que no vuelva a entrar solo.
import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dayjs from "dayjs";
import {
  historicoListo,
  useGeographicProfile,
  type HistoricQuery,
} from "./geographic-profile-context";

export const PARAM_PLACA = "licensePlate";
export const PARAM_DESDE = "date_range_from";
export const PARAM_HASTA = "date_range_to";

/** Una fecha de la URL como ISO; vacía si no es una fecha. */
function iso(valor: string | null): string {
  const v = valor?.trim() ?? "";
  if (!v) return "";
  const d = dayjs(v);
  return d.isValid() ? d.format() : "";
}

/** Lo que la barra de filtros pide a Histórico. */
export function historicoDeUrl(
  params: Pick<URLSearchParams, "get">
): HistoricQuery {
  return {
    placa: params.get(PARAM_PLACA)?.trim().toUpperCase() ?? "",
    desde: iso(params.get(PARAM_DESDE)),
    hasta: iso(params.get(PARAM_HASTA)),
  };
}

/**
 * Cambia parámetros de la URL como lo hace la barra de filtros (con el router
 * de Next, que conoce el basePath /app): así la barra y el mapa leen lo mismo
 * en el mismo render.
 */
export function useEscribirEnUrl() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return useCallback(
    (cambios: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [clave, valor] of Object.entries(cambios)) {
        if (valor) params.set(clave, valor);
        else params.delete(clave);
      }
      const qs = params.toString();
      if (qs === searchParams.toString()) return;
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams]
  );
}

export default function HistoricUrlSync() {
  const { activeView, setActiveView, setHistorico } = useGeographicProfile();
  const searchParams = useSearchParams();
  const { placa, desde, hasta } = historicoDeUrl(searchParams);
  const escribirEnUrl = useEscribirEnUrl();
  const vista = useRef(activeView);
  vista.current = activeView;

  // URL → Histórico: siempre lo que dicen los filtros; con patente y rango,
  // además, se abre Histórico (salvo en Lugares, que no se interrumpe)
  useEffect(() => {
    const pedido = { placa, desde, hasta };
    setHistorico(pedido);
    if (
      historicoListo(pedido) &&
      vista.current !== "historic" &&
      vista.current !== "places"
    )
      setActiveView("historic");
  }, [placa, desde, hasta, setHistorico, setActiveView]);

  // al salir de Histórico se quita el rango: si no, volvería a abrirse
  const antes = useRef(activeView);
  useEffect(() => {
    const salio = antes.current === "historic" && activeView !== "historic";
    antes.current = activeView;
    if (salio) escribirEnUrl({ [PARAM_DESDE]: null, [PARAM_HASTA]: null });
  }, [activeView, escribirEnUrl]);

  return null;
}
