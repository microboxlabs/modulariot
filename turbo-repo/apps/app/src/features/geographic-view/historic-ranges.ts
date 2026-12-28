// Los rangos de tiempo de Histórico: los rápidos que ofrece el filtro de
// fechas de la vista geográfica y el máximo que acepta el modulith.
import dayjs from "dayjs";
import type { QuickRangeDef } from "@/features/dashboard/components/dashboard-filter-bar/time-range-picker";

/** El modulith no responde rangos de más de 7 días. */
export const MAX_DIAS_HISTORICO = 7;

/**
 * Rangos rápidos para seguir un vehículo: de una hora a una semana, todos
 * dentro de los 7 días (exactos: "últimos 7 días" es ahora menos 7 días).
 */
export const RANGOS_HISTORICO: QuickRangeDef[] = [
  {
    labelKey: "lastHour",
    getValue: () => ({ from: dayjs().subtract(1, "hour"), to: dayjs() }),
  },
  {
    labelKey: "last6Hours",
    getValue: () => ({ from: dayjs().subtract(6, "hour"), to: dayjs() }),
  },
  {
    labelKey: "last12Hours",
    getValue: () => ({ from: dayjs().subtract(12, "hour"), to: dayjs() }),
  },
  {
    labelKey: "last24Hours",
    getValue: () => ({ from: dayjs().subtract(24, "hour"), to: dayjs() }),
  },
  {
    labelKey: "today",
    getValue: () => ({ from: dayjs().startOf("day"), to: dayjs() }),
  },
  {
    labelKey: "yesterday",
    getValue: () => ({
      from: dayjs().subtract(1, "day").startOf("day"),
      to: dayjs().subtract(1, "day").endOf("day"),
    }),
  },
  {
    labelKey: "last3Days",
    getValue: () => ({ from: dayjs().subtract(3, "day"), to: dayjs() }),
  },
  {
    labelKey: "last7Days",
    getValue: () => ({ from: dayjs().subtract(7, "day"), to: dayjs() }),
  },
];
