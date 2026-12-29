"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useMediaQuery } from "@/features/layout/hooks/use-media-query";
import { ErrorBoundary } from "@/features/common/components/error-boundary/error-boundary";
import FileImages from "@/features/task-forms/components/task-bento-form/components/side-data/multimedia-manager.tsx/gallery/file-images";
import type { BoardCard } from "../board/board-api";
import { createTripsSource } from "../documents/documents-api";
import { TripMap } from "./trip-map";

/** Lo que dura el pliegue de las columnas (duration-500). */
const DURACION_MS = 500;

/** The map and the trip's multimedia side by side; opening a file hides the map and gives the viewer the row. */
export function TripMediaSection({
  card,
  general,
  d,
  lang,
}: Readonly<{
  card: BoardCard;
  general: I18nRecord;
  d: I18nRecord;
  lang: string;
}>) {
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Lugares o la línea de tiempo abiertos en el mapa: como en el bento, el
  // visor multimedia se pliega hacia la derecha y el mapa toma todo el ancho
  const [anchoCompleto, setAnchoCompleto] = useState(false);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const hideMedia = anchoCompleto && desktop;
  // al plegarse, el contenido del visor queda fijo a su ancho de antes: se
  // desliza entero hacia afuera, sin aplastarse
  const columnaMultimedia = useRef<HTMLDivElement>(null);
  const [anchoFijo, setAnchoFijo] = useState<number | null>(null);
  const cambiarAncho = (abierto: boolean) => {
    if (abierto && columnaMultimedia.current) {
      setAnchoFijo(columnaMultimedia.current.offsetWidth);
    }
    setAnchoCompleto(abierto);
  };
  // al volver: suelta el ancho fijo cuando la columna ya terminó de abrirse
  useEffect(() => {
    if (anchoCompleto || anchoFijo === null) return;
    const t = window.setTimeout(() => setAnchoFijo(null), DURACION_MS);
    return () => window.clearTimeout(t);
  }, [anchoCompleto, anchoFijo]);
  // al entrar a ese modo, la sección queda centrada en el alto de la
  // pantalla (tras crecer: el centrado usa su alto final)
  useEffect(() => {
    if (!anchoCompleto || expanded) return;
    const t = window.setTimeout(
      () =>
        ref.current?.scrollIntoView({ behavior: "smooth", block: "center" }),
      DURACION_MS
    );
    return () => window.clearTimeout(t);
  }, [anchoCompleto, expanded]);
  const source = useMemo(
    () => createTripsSource(card.tripId, lang),
    [card.tripId, lang]
  );

  useEffect(() => {
    if (expanded)
      ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [expanded]);

  return (
    <div
      ref={ref}
      className="flex w-full transition-all duration-500 ease-in-out"
      // con Lugares o la línea de tiempo, el mapa también gana alto
      style={{
        height: expanded
          ? "min(95vh, 900px)"
          : anchoCompleto
            ? "min(85vh, 800px)"
            : "560px",
      }}
    >
      <div
        className="hidden overflow-hidden rounded-lg border border-gray-300 bg-white transition-all duration-500 ease-in-out lg:flex dark:border-gray-700 dark:bg-gray-800"
        style={{
          width: expanded ? "0%" : anchoCompleto ? "100%" : "66.666%",
          marginRight: expanded || anchoCompleto ? "0px" : "8px",
          opacity: expanded ? 0 : 1,
          minWidth: 0,
        }}
      >
        <ErrorBoundary
          fallback={
            <p className="p-4 text-sm text-gray-500">{tr("error", d)}</p>
          }
        >
          <TripMap
            card={card}
            general={general}
            onLugaresChange={cambiarAncho}
          />
        </ErrorBoundary>
      </div>
      <div
        ref={columnaMultimedia}
        className="flex flex-1 overflow-hidden rounded-lg border border-gray-300 bg-white transition-all duration-500 ease-in-out dark:border-gray-700 dark:bg-gray-800"
        style={{
          minWidth: 0,
          ...(hideMedia ? { borderWidth: 0, opacity: 0 } : {}),
        }}
        aria-hidden={hideMedia}
        inert={hideMedia}
      >
        <div
          className="h-full shrink-0"
          style={{ width: desktop ? (anchoFijo ?? "100%") : "100%" }}
        >
          <ErrorBoundary
            fallback={
              <p className="p-4 text-sm text-gray-500">{tr("error", d)}</p>
            }
          >
            <FileImages
              task={null}
              source={source}
              dictionary={general}
              isExpanded={expanded}
              onRequestExpand={() => setExpanded(true)}
              onRequestCollapse={() => setExpanded(false)}
            />
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
}
