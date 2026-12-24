"use client";

import type { AvisoFiltro } from "@/features/layout/components/secured-navbar/searchbar/abrir-filtro";

/**
 * Pie de un panel de filtro que guía: una barra de pasos (el hecho y el
 * actual en azul) y qué hacer aquí, en texto tenue.
 */
export function PanelAviso({ aviso }: Readonly<{ aviso: AvisoFiltro }>) {
  return (
    <div
      data-panel-aviso
      className="mt-2 flex items-center gap-2 border-t border-gray-200 px-1 pt-2 pb-0.5 dark:border-gray-700"
    >
      <div className="flex shrink-0 gap-1" aria-hidden>
        {Array.from({ length: aviso.total }, (_, i) => (
          <span
            key={i}
            className={`h-1 w-3 rounded-full ${
              i < aviso.n ? "bg-blue-500" : "bg-gray-300 dark:bg-gray-600"
            }`}
          />
        ))}
      </div>
      <span className="text-[11px] text-gray-500 dark:text-gray-400">
        <span className="font-medium text-gray-700 dark:text-gray-200">
          {aviso.n}/{aviso.total}
        </span>{" "}
        {aviso.texto}
      </span>
    </div>
  );
}
