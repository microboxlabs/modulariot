"use client";

// El gráfico de Histórico, como los de precios: en el mismo gráfico, por
// capas que se prenden y apagan, la velocidad, los síntomas (de fondo, en su
// color de nivel) y los tramos sin señal; abajo, el navegador con la vista
// previa de la velocidad de todo el rango, que recorta qué parte se ve y se
// reproduce. La línea vertical es el cabezal: un clic o un arrastre lo mueve.
import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { init, type ECharts, type EChartsOption } from "echarts";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { duracionHueco, type Hueco } from "./historic-playback";
import type { CasoDelRango } from "./use-casos-del-rango";

const AZUL = "#1C64F2";

/**
 * Colores sólidos por nivel para la franja: los del mapa son muy pálidos
 * (1, 2) o negros (4), que en tema oscuro desaparecen.
 */
export const COLOR_NIVEL: Record<number, string> = {
  0: "#3B82F6",
  1: "#FDA4AF",
  2: "#FB7185",
  3: "#E11D48",
  4: "#7F1D1D",
};

/** Las capas del gráfico, que se prenden y apagan. */
export type CapaGrafico = "velocidad" | "sintomas" | "sinSenal";
export type CapasGrafico = Record<CapaGrafico, boolean>;

/** Un tramo de la franja: el nivel más alto en ese lapso y sus casos. */
export type SegmentoNivel = {
  desde: number;
  hasta: number;
  nivel: number;
  nombres: string[];
};

/**
 * Los casos aplanados en una sola fila: en cada instante, el nivel más alto
 * de los casos abiertos (sin apilar transparencias); los tramos seguidos del
 * mismo nivel y los mismos casos se unen.
 */
export function segmentosPorNivel(
  casos: CasoDelRango[],
  desde: number,
  hasta: number
): SegmentoNivel[] {
  const recortados = casos
    .map((c) => ({
      ...c,
      desde: Math.max(c.desde, desde),
      hasta: Math.min(c.hasta, hasta),
    }))
    .filter((c) => c.hasta > c.desde);
  const bordes = [
    ...new Set(recortados.flatMap((c) => [c.desde, c.hasta])),
  ].sort((a, b) => a - b);
  const segmentos: SegmentoNivel[] = [];
  for (let i = 0; i < bordes.length - 1; i++) {
    const a = bordes[i];
    const b = bordes[i + 1];
    const abiertos = recortados.filter((c) => c.desde <= a && c.hasta >= b);
    if (abiertos.length === 0) continue;
    const nivel = Math.max(...abiertos.map((c) => c.nivel));
    const nombres = [
      ...new Set(
        abiertos.filter((c) => c.nivel === nivel).map((c) => c.nombre)
      ),
    ];
    const previo = segmentos.at(-1);
    if (
      previo &&
      previo.hasta === a &&
      previo.nivel === nivel &&
      previo.nombres.join() === nombres.join()
    ) {
      previo.hasta = b;
    } else {
      segmentos.push({ desde: a, hasta: b, nivel, nombres });
    }
  }
  return segmentos;
}

/** El nombre de un síntoma en el idioma de la página, si lo hay. */
export function nombreSintoma(nombre: string, dict: I18nRecord): string {
  const tipos = (dict.symptoms as I18nRecord | undefined)?.types as
    | Record<string, string>
    | undefined;
  return tipos?.[nombre] || nombre;
}

/** Las medianoches dentro del rango (sin la de su comienzo). */
export function medianoches(desde: number, hasta: number): number[] {
  const res: number[] = [];
  let d = dayjs(desde).startOf("day").add(1, "day");
  while (d.valueOf() < hasta) {
    res.push(d.valueOf());
    d = d.add(1, "day");
  }
  return res;
}

/** La velocidad en el tiempo, con un corte (null) en cada hueco. */
export function serieVelocidad(
  pulsos: HistoricSignal[],
  tiempos: number[],
  huecos: { desdeMs: number }[]
): [number, number | null][] {
  const cortes = new Set(huecos.map((h) => h.desdeMs));
  const serie: [number, number | null][] = [];
  pulsos.forEach((p, i) => {
    serie.push([tiempos[i], Number(p.speed) || 0]);
    if (cortes.has(tiempos[i])) serie.push([tiempos[i] + 1, null]);
  });
  return serie;
}

export default function HistoricChart({
  dict,
  pulsos,
  tiempos,
  huecos,
  casos,
  rangoDesde,
  rangoHasta,
  cabezal,
  onCabezal,
  onVentana,
  onHover,
  resaltado,
  capas,
  alto = 140,
}: Readonly<{
  dict: I18nRecord;
  pulsos: HistoricSignal[];
  tiempos: number[];
  /** los huecos de todo el rango, con sus instantes */
  huecos: Hueco[];
  casos: CasoDelRango[];
  rangoDesde: number;
  rangoHasta: number;
  /** el instante del cabezal (ms) */
  cabezal: number;
  onCabezal: (t: number) => void;
  onVentana: (ventana: { desde: number; hasta: number }) => void;
  /** el instante bajo el cursor (null al salir del gráfico) */
  onHover?: (t: number | null) => void;
  /** un caso a marcar en el gráfico (el del ícono bajo el mouse en el mapa) */
  resaltado?: { desde: number; hasta: number; nivel: number } | null;
  /** qué se dibuja en el gráfico */
  capas: CapasGrafico;
  /** alto del gráfico en px */
  alto?: number;
}>) {
  const elemento = useRef<HTMLDivElement>(null);
  const grafico = useRef<ECharts | null>(null);
  const callbacks = useRef({ onCabezal, onVentana, onHover });
  callbacks.current = { onCabezal, onVentana, onHover };
  // dónde empieza lo que se ve (cambia con el navegador)
  const [inicioVisible, setInicioVisible] = useState<number | null>(null);
  useEffect(() => setInicioVisible(null), [rangoDesde, rangoHasta]);
  const rango = useRef({ desde: rangoDesde, hasta: rangoHasta });
  rango.current = { desde: rangoDesde, hasta: rangoHasta };

  const oscuro =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");
  const texto = oscuro ? "#9CA3AF" : "#6B7280";
  const lineas = oscuro ? "rgba(75,85,99,0.5)" : "rgba(209,213,219,0.7)";
  const sinSenal = tr("geographic_view.historic.no_signal", dict);
  const kmh = tr("geographic_view.speed", dict);

  const segmentos = useMemo(
    () => segmentosPorNivel(casos, rangoDesde, rangoHasta),
    [casos, rangoDesde, rangoHasta]
  );
  const serie = useMemo(
    () => serieVelocidad(pulsos, tiempos, huecos),
    [pulsos, tiempos, huecos]
  );
  // la escala de la velocidad no cambia al prender o apagar capas
  const maxVelocidad = useMemo(
    () => Math.max(10, ...pulsos.map((p) => Number(p.speed) || 0)),
    [pulsos]
  );

  const colorearPorSintoma =
    capas.velocidad && capas.sintomas && segmentos.length > 0;

  const opcion = useMemo<EChartsOption>(() => {
    const ejeTiempo = {
      type: "time" as const,
      min: rangoDesde,
      max: rangoHasta,
      axisTick: { show: false },
      splitLine: { show: false },
    };
    const areaVelocidad = {
      color: {
        type: "linear" as const,
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [
          { offset: 0, color: "rgba(28,100,242,0.35)" },
          { offset: 1, color: "rgba(28,100,242,0.02)" },
        ],
      },
    };
    return {
      animation: false,
      grid: [
        // el gráfico: velocidad, síntomas y sin señal en el mismo lugar
        // a todo el ancho; arriba, lugar para la fecha de cada día
        { left: 0, right: 0, top: 16, bottom: 52 },
        // la vista previa del navegador: la velocidad de todo el rango
        { left: 0, right: 0, bottom: 4, height: 24 },
      ],
      // la hora, la velocidad y, si había, el síntoma de ese momento
      // la línea del cursor sí; el cuadro no: lo que hay bajo el cursor se
      // muestra en la sección de información, arriba de la barra
      tooltip: {
        trigger: "axis",
        showContent: false,
        axisPointer: { type: "line" },
        confine: true,
      },
      // con velocidad y síntomas: la línea y su área toman el color del
      // nivel mientras hay un caso abierto (azul el resto del tiempo)
      ...(colorearPorSintoma
        ? {
            visualMap: {
              type: "piecewise" as const,
              show: false,
              dimension: 0,
              seriesIndex: 0,
              pieces: segmentos.map((seg) => ({
                gte: seg.desde,
                lt: seg.hasta,
                color: COLOR_NIVEL[seg.nivel] ?? COLOR_NIVEL[0],
              })),
              outOfRange: { color: AZUL },
            },
          }
        : {}),
      xAxis: [
        {
          ...ejeTiempo,
          gridIndex: 0,
          axisLine: { lineStyle: { color: lineas } },
          axisLabel: {
            color: texto,
            fontSize: 10,
            hideOverlap: true,
            margin: 6,
            // la primera y la última hora, dentro del gráfico (no cortadas)
            alignMinLabel: "left",
            alignMaxLabel: "right",
            // solo la hora: el cambio de día va arriba, con su línea
            formatter: (v: number) => dayjs(v).format("HH:mm"),
          },
        },
        {
          ...ejeTiempo,
          gridIndex: 1,
          axisLine: { show: false },
          axisLabel: { show: false },
        },
      ],
      yAxis: [
        {
          type: "value",
          gridIndex: 0,
          min: 0,
          max: maxVelocidad,
          axisLabel: { show: false },
          splitLine: { show: false },
        },
        {
          type: "value",
          gridIndex: 1,
          min: 0,
          max: maxVelocidad,
          show: false,
        },
      ],
      dataZoom: [
        {
          // solo el gráfico se acerca; la vista previa muestra todo el rango
          type: "slider",
          xAxisIndex: [0],
          filterMode: "none",
          height: 24,
          bottom: 4,
          left: 0,
          right: 0,
          showDetail: false,
          showDataShadow: false,
          brushSelect: false,
          backgroundColor: "rgba(0,0,0,0)",
          borderColor: lineas,
          fillerColor: "rgba(28,100,242,0.18)",
          handleStyle: { color: AZUL, borderColor: AZUL },
          moveHandleStyle: { color: AZUL },
        },
      ],
      series: [
        {
          id: "velocidad",
          name: kmh,
          type: "line",
          xAxisIndex: 0,
          yAxisIndex: 0,
          showSymbol: false,
          connectNulls: false,
          // en rangos largos dibuja menos puntos, sin perder picos
          sampling: "lttb",
          lineStyle: {
            ...(colorearPorSintoma ? {} : { color: AZUL }),
            width: 1.2,
            opacity: capas.velocidad ? 0.9 : 0,
          },
          // coloreada por síntoma, el área toma el color de la línea
          areaStyle: !capas.velocidad
            ? { opacity: 0 }
            : colorearPorSintoma
              ? { opacity: 0.22 }
              : areaVelocidad,
          tooltip: { show: capas.velocidad },
          data: serie,
          markLine: {
            symbol: "none",
            silent: true,
            animation: false,
            label: { show: false },
            lineStyle: {
              color: oscuro ? "#F9FAFB" : "#111827",
              width: 1.5,
              type: "solid",
            },
            data: [{ xAxis: cabezal }],
          },
        },
        // capa "sin señal": un rayado tenue, más oscuro que el fondo
        {
          id: "sin-senal",
          type: "line",
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: [],
          markArea: {
            silent: false,
            label: { show: false },
            tooltip: { show: true },
            itemStyle: {
              color: oscuro ? "rgba(17,24,39,0.45)" : "rgba(243,244,246,0.8)",
              decal: {
                symbol: "rect",
                symbolSize: 1,
                dashArrayX: [1, 0],
                dashArrayY: [1, 5],
                rotation: -Math.PI / 4,
                color: oscuro
                  ? "rgba(156,163,175,0.22)"
                  : "rgba(107,114,128,0.22)",
              },
            },
            data: capas.sinSenal
              ? huecos.map((h) => [
                  {
                    name: `${sinSenal} · ${duracionHueco(h.minutos)}`,
                    xAxis: h.desdeMs,
                  },
                  { xAxis: h.hastaMs },
                ])
              : [],
          },
        },
        // capa "síntomas" sin la velocidad: de fondo, en su color de nivel;
        // el más alto en cada momento
        {
          id: "sintomas",
          name: tr("geographic_view.historic.symptoms", dict),
          type: "line",
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: [],
          markArea: {
            silent: false,
            label: { show: false },
            tooltip: { show: true },
            // de fondo solo sin la velocidad (con ella, la colorea)
            data:
              capas.sintomas && !colorearPorSintoma
                ? segmentos.map((seg) => [
                    {
                      name: seg.nombres
                        .map((n) => nombreSintoma(n, dict))
                        .join(" · "),
                      xAxis: seg.desde,
                      itemStyle: {
                        color: COLOR_NIVEL[seg.nivel] ?? COLOR_NIVEL[0],
                        opacity: 0.35,
                      },
                    },
                    { xAxis: seg.hasta },
                  ])
                : [],
          },
        },
        // el caso bajo el mouse en el mapa: su lapso, marcado (lo llena el
        // efecto de abajo, sin rehacer el gráfico)
        {
          id: "resaltado",
          type: "line",
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: [],
          markArea: { silent: true, data: [] },
        },
        // cada cambio de día: una línea con su fecha arriba
        {
          id: "dias",
          type: "line",
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: [],
          markLine: {
            symbol: "none",
            silent: true,
            animation: false,
            lineStyle: { color: texto, width: 1, type: "dashed", opacity: 0.6 },
            label: {
              position: "end",
              distance: 2,
              color: texto,
              fontSize: 10,
              formatter: (p: { value?: unknown }) =>
                dayjs(Number(p.value)).format("DD/MM/YYYY"),
            },
            data: medianoches(rangoDesde, rangoHasta).map((m) => ({
              xAxis: m,
            })),
          },
        },
        // la vista previa bajo el navegador: la velocidad, sin acercar
        {
          id: "vista-previa",
          type: "line",
          xAxisIndex: 1,
          yAxisIndex: 1,
          showSymbol: false,
          connectNulls: false,
          sampling: "lttb",
          silent: true,
          tooltip: { show: false },
          lineStyle: { color: AZUL, width: 1, opacity: 0.5 },
          areaStyle: { color: AZUL, opacity: 0.12 },
          data: serie,
        },
      ],
    };
    // el cabezal va aparte (cada cuadro de la reproducción)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    serie,
    segmentos,
    huecos,
    capas,
    maxVelocidad,
    rangoDesde,
    rangoHasta,
    dict,
    oscuro,
  ]);

  // crear el gráfico, sus eventos y su tamaño
  useEffect(() => {
    if (!elemento.current) return;
    const g = init(elemento.current, undefined, { renderer: "canvas" });
    grafico.current = g;
    g.on("datazoom", () => {
      const dz = (
        g.getOption().dataZoom as {
          start?: number;
          end?: number;
          startValue?: number;
          endValue?: number;
        }[]
      )[0];
      if (!dz) return;
      // en un eje de tiempo trae los instantes; si no, se sacan del porcentaje
      const { desde: d0, hasta: d1 } = rango.current;
      const desde = dz.startValue ?? d0 + ((dz.start ?? 0) / 100) * (d1 - d0);
      const hasta = dz.endValue ?? d0 + ((dz.end ?? 100) / 100) * (d1 - d0);
      callbacks.current.onVentana({ desde, hasta });
      setInicioVisible(desde);
    });
    // clic o arrastre sobre el gráfico: el cabezal va a ese instante
    const zr = g.getZr();
    let arrastrando = false;
    const llevar = (e: { offsetX: number; offsetY: number }) => {
      const punto = [e.offsetX, e.offsetY];
      if (!g.containPixel({ gridIndex: 0 }, punto)) return false;
      const [t] = g.convertFromPixel({ gridIndex: 0 }, punto) as number[];
      if (Number.isFinite(t)) callbacks.current.onCabezal(t);
      return true;
    };
    zr.on("mousedown", (e) => {
      arrastrando = llevar(e);
    });
    zr.on("mousemove", (e) => {
      if (arrastrando) llevar(e);
      // el instante bajo el cursor, para la sección de información
      const punto = [e.offsetX, e.offsetY];
      if (g.containPixel({ gridIndex: 0 }, punto)) {
        const [t] = g.convertFromPixel({ gridIndex: 0 }, punto) as number[];
        callbacks.current.onHover?.(Number.isFinite(t) ? t : null);
      } else callbacks.current.onHover?.(null);
    });
    zr.on("globalout", () => callbacks.current.onHover?.(null));
    const soltar = () => {
      arrastrando = false;
    };
    zr.on("mouseup", soltar);
    zr.on("globalout", soltar);
    const ro = new ResizeObserver(() => g.resize());
    ro.observe(elemento.current);
    return () => {
      ro.disconnect();
      g.dispose();
      grafico.current = null;
    };
  }, []);

  // los datos: todo de nuevo, pero el recorte del navegador se conserva
  useEffect(() => {
    const g = grafico.current;
    if (!g) return;
    const previo = (
      g.getOption()?.dataZoom as { start?: number; end?: number }[] | undefined
    )?.[0];
    g.setOption(opcion, { notMerge: true });
    if (previo?.start != null && previo?.end != null)
      g.dispatchAction({
        type: "dataZoom",
        start: previo.start,
        end: previo.end,
      });
  }, [opcion]);

  // el caso resaltado desde el mapa: su lapso con borde, en su color
  useEffect(() => {
    const color = resaltado
      ? (COLOR_NIVEL[resaltado.nivel] ?? COLOR_NIVEL[0])
      : AZUL;
    grafico.current?.setOption({
      series: [
        {
          id: "resaltado",
          markArea: {
            silent: true,
            itemStyle: {
              color,
              opacity: 0.35,
              borderColor: color,
              borderWidth: 2,
            },
            data: resaltado
              ? [
                  [
                    { xAxis: Math.max(resaltado.desde, rangoDesde) },
                    { xAxis: Math.min(resaltado.hasta, rangoHasta) },
                  ],
                ]
              : [],
          },
        },
      ],
    });
  }, [resaltado, rangoDesde, rangoHasta, opcion]);

  // el cabezal, solo su línea
  useEffect(() => {
    grafico.current?.setOption({
      series: [{ id: "velocidad", markLine: { data: [{ xAxis: cabezal }] } }],
    });
  }, [cabezal]);

  // la fecha del día que se ve a la izquierda, fija ahí (como en los
  // gráficos de precios): con un día largo, igual se sabe qué día es
  const diaVisible = inicioVisible ?? rangoDesde;
  return (
    <div className="relative w-full">
      <div
        ref={elemento}
        data-historic-chart
        style={{ height: alto }}
        className="w-full cursor-pointer"
      />
      <span
        data-historic-day
        className="pointer-events-none absolute top-0 left-0 rounded bg-white/90 px-1 text-[10px] font-medium text-gray-600 dark:bg-gray-800/90 dark:text-gray-300"
      >
        {dayjs(diaVisible).format("DD/MM/YYYY")}
      </span>
    </div>
  );
}
