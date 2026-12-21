"use client";

// Los síntomas de Histórico como en Ajustes › Síntomas: su ícono (el que se
// eligió en su definición) y la condición de su nivel, por nombre.
import { useMemo } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { useSymptomDefinitions } from "@/features/symptoms/maintainer/maintainer-api";
import SymptomIcon from "@/features/symptoms/components/symtom-icon";
import { pin_conditions } from "../../types/pin_conditions";

/** El tipo de ícono de cada síntoma, por su clave y por su nombre. */
export function useIconosSintomas(): (nombre: string) => string {
  const { data } = useSymptomDefinitions();
  const iconos = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of data ?? []) {
      const icono = s.definition.icon;
      if (!icono) continue;
      m.set(s.definition.key.toLowerCase(), icono);
      m.set(s.definition.name.toLowerCase(), icono);
    }
    return m;
  }, [data]);
  // sin ícono configurado, SymptomIcon busca el del nombre del síntoma
  return (nombre) => iconos.get(nombre.trim().toLowerCase()) ?? nombre;
}

/** La clave de la condición de un nivel ("compromised_condition"…). */
function condicion(nivel: number) {
  return pin_conditions[String(nivel) as keyof typeof pin_conditions];
}

/** El nombre de la condición de un nivel, en el idioma de la página. */
export function nombreCondicion(nivel: number, dict: I18nRecord): string {
  const c = condicion(nivel);
  if (!c) return "—";
  const texto = trDynamic(`symptoms.${c.label}`, dict);
  return texto.charAt(0).toUpperCase() + texto.slice(1).toLowerCase();
}

/** El ícono de la condición de un nivel (el de los pines del mapa). */
export function iconoCondicion(nivel: number): string {
  return condicion(nivel)?.icon ?? pin_conditions["0"].icon;
}

/** El ícono del síntoma, chico, en su círculo (como en Ajustes). */
export function IconoSintoma({
  tipo,
  nombre,
  dict,
  size = "h-5 w-5",
}: Readonly<{
  tipo: string;
  nombre: string;
  dict: I18nRecord;
  size?: string;
}>) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 dark:bg-gray-200 ${size}`}
    >
      <SymptomIcon type={tipo} dict={dict} size={size} fixed_label={nombre} />
    </span>
  );
}
