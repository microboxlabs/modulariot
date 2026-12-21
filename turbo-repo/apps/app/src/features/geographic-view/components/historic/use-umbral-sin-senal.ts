// Cuánto silencio es "sin señal" en Histórico: lo decide la organización en
// su síntoma de pérdida de señal (Ajustes › Síntomas), el que mide
// `check.signal_lost_minutes`. Su primer nivel, el umbral más bajo, es
// desde cuándo la torre de control ya lo cuenta como señal perdida.
import { useSymptomDefinitions } from "@/features/symptoms/maintainer/maintainer-api";
import type { SymptomSummary } from "@/features/symptoms/maintainer/maintainer-api";
import { parseThresholds } from "@/features/symptoms/maintainer/level-thresholds";
import { HUECO_MS_POR_DEFECTO } from "./historic-playback";

/** La medida del síntoma de pérdida de señal (minutos sin señal). */
export const MEDIDA_SIN_SENAL = "check.signal_lost_minutes";

const ORDEN_ESTADO = { ACTIVE: 0, TEST: 1, OFF: 2 } as const;

/**
 * Los minutos desde los que la organización considera perdida la señal: el
 * menor límite inferior de los niveles que aplican, en la versión publicada
 * del síntoma (el ACTIVE antes que el TEST, y este antes que uno apagado).
 * Null si no hay uno así.
 */
export function minutosSinSenal(
  sintomas: SymptomSummary[] | undefined
): number | null {
  const candidatos = (sintomas ?? [])
    .filter(
      (s) => s.current?.spec?.measure?.expression?.trim() === MEDIDA_SIN_SENAL
    )
    .sort(
      (a, b) =>
        ORDEN_ESTADO[a.definition.state] - ORDEN_ESTADO[b.definition.state]
    );
  for (const s of candidatos) {
    const limites = (s.current?.spec?.levels ?? [])
      .filter((l) => l.applies)
      .map((l) => parseThresholds(l.when)?.measure.lower?.value)
      .filter((v): v is number => typeof v === "number" && v > 0);
    if (limites.length > 0) return Math.min(...limites);
  }
  return null;
}

/**
 * El umbral en ms; mientras carga, sin síntoma o sin permiso para leerlo, el
 * de por defecto. Sin `enabled` no se pide nada.
 */
export function useUmbralSinSenal(enabled = true): number {
  const { data } = useSymptomDefinitions(enabled);
  const minutos = minutosSinSenal(data);
  return minutos === null ? HUECO_MS_POR_DEFECTO : minutos * 60_000;
}
