"use client";

// Los síntomas de Histórico como en Ajustes › Síntomas: su ícono (el que se
// eligió en su definición) y la condición de su nivel, por nombre.
import { useMemo } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { useSymptomDefinitions } from "@/features/symptoms/maintainer/maintainer-api";
import Image from "next/image";
import { getSymptom } from "@/features/symptoms/components/table-item.type";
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
  // sin ícono configurado, getSymptom busca el del nombre del síntoma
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

/**
 * El ícono del síntoma entero, sin círculo (no se recorta). En tema oscuro se
 * invierte: los íconos son grises oscuros y desaparecían sobre el fondo; el
 * giro de tono devuelve a los de color (el rojo de la velocidad) su tono.
 */
export function IconoSintoma({
  tipo,
  nombre,
  className = "h-6 w-6",
}: Readonly<{
  tipo: string;
  nombre: string;
  className?: string;
}>) {
  return (
    <Image
      src={getSymptom(tipo).icon}
      alt={nombre}
      title={nombre}
      width={32}
      height={32}
      className={`${className} shrink-0 object-contain dark:hue-rotate-180 dark:invert`}
    />
  );
}
