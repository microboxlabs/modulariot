"use client";

// Las capas de Histórico como en un editor de imágenes: una fila por capa, el
// ojo la enciende o apaga, y todas (van en deck.gl) se ordenan arrastrando
// (arriba = encima). Al arrastrar, la fila sigue al puntero y las demás se
// corren para abrir el espacio donde caerá: entre dos filas, al inicio o al
// final. Con el teclado, flecha arriba o abajo sobre su asa la mueven. Con el
// conteo de cada una, sirve para encontrar cuál pesa.
import { useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  TbEye,
  TbEyeOff,
  TbGripVertical,
  TbRoute,
  TbTruck,
  TbAlertTriangle,
  TbWifiOff,
  TbLayoutSidebarRightCollapse,
} from "react-icons/tb";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  desplazamiento,
  destinoArrastre,
  moverA,
  type CapaDibujo,
  type CapaHistorico,
} from "./capas-historico";

const ICONOS: Record<CapaHistorico, typeof TbTruck> = {
  camion: TbTruck,
  sintomas: TbAlertTriangle,
  ruta: TbRoute,
  sinSenal: TbWifiOff,
};

/** Alto de una fila si el navegador no lo da (tests): py-1.5 + 16 px. */
const ALTO_FILA = 28;

type Arrastre = {
  id: CapaDibujo;
  /** su posición al empezar */
  desde: number;
  /** dónde se tomó (y del puntero) */
  y0: number;
  dy: number;
  alto: number;
};

/** Cómo se ve una fila mientras otra (o ella) se arrastra. */
function estiloFila(
  j: number,
  arrastre: Arrastre | null,
  destino: number
): CSSProperties | undefined {
  if (!arrastre) return undefined;
  if (j === arrastre.desde)
    return { transform: `translateY(${arrastre.dy}px)` };
  const corrimiento = desplazamiento(j, arrastre.desde, destino, arrastre.alto);
  return { transform: `translateY(${corrimiento}px)` };
}

function Fila({
  id,
  dict,
  visible,
  conteo,
  arrastrando,
  hayArrastre,
  estilo,
  onAlternar,
  onTomar,
  onMover,
  onSoltar,
  onTecla,
}: Readonly<{
  id: CapaDibujo;
  dict: I18nRecord;
  visible: boolean;
  conteo?: number;
  /** esta es la que se arrastra */
  arrastrando: boolean;
  /** alguna se arrastra: las demás se corren con transición */
  hayArrastre: boolean;
  estilo?: CSSProperties;
  onAlternar: () => void;
  onTomar: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onMover: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onSoltar: () => void;
  onTecla: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
}>) {
  const Icono = ICONOS[id];
  const nombre = tr(`geographic_view.layers.historic_${id}`, dict);
  return (
    <li
      data-capa-historico={id}
      data-arrastrando={arrastrando || undefined}
      style={estilo}
      className={twMerge(
        "relative flex items-center gap-2 px-3 py-1.5 text-xs text-gray-700 select-none dark:text-gray-200",
        hayArrastre &&
          !arrastrando &&
          "transition-transform duration-150 ease-out motion-reduce:transition-none",
        arrastrando &&
          "z-10 bg-white shadow-lg ring-1 ring-blue-400 dark:bg-gray-700 dark:ring-blue-500",
        !visible && !arrastrando && "opacity-50"
      )}
    >
      {/* el asa: toda la fila salvo el ojo; se arrastra o se mueve con flechas */}
      <button
        type="button"
        data-asa-capa={id}
        aria-label={`${tr("geographic_view.layers.historic_move", dict)} ${nombre}`}
        title={tr("geographic_view.layers.historic_move_hint", dict)}
        onPointerDown={onTomar}
        onPointerMove={onMover}
        onPointerUp={onSoltar}
        onPointerCancel={onSoltar}
        onKeyDown={onTecla}
        className={twMerge(
          "flex min-w-0 flex-1 touch-none items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 dark:focus-visible:ring-blue-800",
          arrastrando ? "cursor-grabbing" : "cursor-grab"
        )}
      >
        <TbGripVertical className="h-4 w-4 shrink-0 text-gray-400" />
        <Icono className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{nombre}</span>
        {conteo !== undefined && (
          <span className="text-[10px] text-gray-500 tabular-nums dark:text-gray-400">
            {conteo}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-pressed={visible}
        aria-label={nombre}
        onClick={onAlternar}
        className="rounded p-0.5 text-gray-500 hover:bg-gray-200 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
      >
        {visible ? (
          <TbEye className="h-4 w-4" />
        ) : (
          <TbEyeOff className="h-4 w-4" />
        )}
      </button>
    </li>
  );
}

function clasesCaja(embebida: boolean): string {
  if (embebida) return "h-full";
  return "rounded-xl border border-gray-200 bg-white/95 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-800/95";
}

export default function HistoricLayersCard({
  dict,
  orden,
  visible,
  conteos,
  onAlternar,
  onReordenar,
  onOcultar,
  embebida = false,
}: Readonly<{
  dict: I18nRecord;
  /** de arriba hacia abajo: la primera se dibuja encima */
  orden: CapaDibujo[];
  visible: (id: CapaHistorico) => boolean;
  /** cuántos elementos dibuja cada una */
  conteos: Partial<Record<CapaHistorico, number>>;
  onAlternar: (id: CapaHistorico) => void;
  /** el orden nuevo, al soltar una fila (o moverla con el teclado) */
  onReordenar: (orden: CapaDibujo[]) => void;
  /** con él, un botón en el encabezado esconde el panel */
  onOcultar?: () => void;
  /** dentro de la barra de la línea de tiempo: sin caja flotante */
  embebida?: boolean;
}>) {
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  // el último estado, para soltar sin depender de un render pendiente
  const arrastreRef = useRef<Arrastre | null>(null);
  const fijar = (a: Arrastre | null) => {
    arrastreRef.current = a;
    setArrastre(a);
  };
  const destino = arrastre
    ? destinoArrastre(arrastre.desde, arrastre.dy, arrastre.alto, orden.length)
    : -1;

  const tomar = (id: CapaDibujo, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const fila = e.currentTarget.closest("li");
    const alto = fila?.getBoundingClientRect().height || ALTO_FILA;
    fijar({ id, desde: orden.indexOf(id), y0: e.clientY, dy: 0, alto });
  };
  const mover = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const a = arrastreRef.current;
    if (a) fijar({ ...a, dy: e.clientY - a.y0 });
  };
  const soltar = () => {
    const a = arrastreRef.current;
    fijar(null);
    if (!a) return;
    const hasta = destinoArrastre(a.desde, a.dy, a.alto, orden.length);
    if (hasta !== a.desde) onReordenar(moverA(orden, a.id, hasta));
  };
  const tecla = (id: CapaDibujo, e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const paso = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    const i = orden.indexOf(id);
    const hasta = i + paso;
    if (hasta >= 0 && hasta < orden.length)
      onReordenar(moverA(orden, id, hasta));
  };

  return (
    <section
      aria-label={tr("geographic_view.layers.historic_title", dict)}
      className={twMerge(
        "pointer-events-auto flex w-56 flex-col overflow-hidden",
        clasesCaja(embebida)
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-3 py-2 dark:border-gray-700">
        <h3 className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
          {tr("geographic_view.layers.historic_title", dict)}
        </h3>
        {onOcultar && (
          <button
            type="button"
            onClick={onOcultar}
            aria-label={tr("geographic_view.layers.historic_hide", dict)}
            title={tr("geographic_view.layers.historic_hide", dict)}
            className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <TbLayoutSidebarRightCollapse className="h-4 w-4" />
          </button>
        )}
      </div>
      {/* la lista, un nivel más hundida que el panel (pozo), de borde a borde */}
      <ul className="flex flex-1 flex-col bg-gray-50 py-1 dark:bg-gray-900/60">
        {orden.map((id, j) => (
          <Fila
            key={id}
            id={id}
            dict={dict}
            visible={visible(id)}
            conteo={conteos[id]}
            arrastrando={arrastre?.id === id}
            hayArrastre={arrastre !== null}
            estilo={estiloFila(j, arrastre, destino)}
            onAlternar={() => onAlternar(id)}
            onTomar={(e) => tomar(id, e)}
            onMover={mover}
            onSoltar={soltar}
            onTecla={(e) => tecla(id, e)}
          />
        ))}
      </ul>
    </section>
  );
}
