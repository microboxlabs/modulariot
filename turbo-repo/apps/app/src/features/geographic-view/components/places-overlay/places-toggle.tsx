"use client";

// El botón de Lugares para mapas que no son la vista geográfica (el mapa de
// viaje del bento y de síntomas): la misma barra del notch, con un solo
// ítem y el estado de quien la usa.
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { MdViewTimeline } from "react-icons/md";
import {
  MapNotchBar,
  NOTCH_ITEMS,
  type NotchItem,
} from "../map-notch/map-notch";

const SOLO_LUGARES = NOTCH_ITEMS.filter((item) => item.id === "places");
const SOLO_HISTORICO = NOTCH_ITEMS.filter((item) => item.id === "historic");
// la línea de tiempo sobre los datos en vivo (el bento): el mismo lugar del
// notch que Histórico, con su ícono y su nombre
const SOLO_LINEA: NotchItem[] = [
  {
    id: "historic",
    icon: MdViewTimeline,
    labelKey: "geographic_view.notch.timeline",
  },
];

export default function PlacesToggle({
  dict,
  abierto,
  onCambiar,
  historico,
}: Readonly<{
  dict: I18nRecord;
  /** Lugares; sin `onCambiar` (sin permiso) no aparece */
  abierto: boolean;
  onCambiar?: (abierto: boolean) => void;
  /** Histórico, bajo Lugares (como en la vista geográfica) */
  historico?: {
    abierto: boolean;
    onCambiar: (abierto: boolean) => void;
    /** como línea de tiempo (sin dejar los datos en vivo) */
    comoLinea?: boolean;
  };
}>) {
  const items = [
    ...(onCambiar ? SOLO_LUGARES : []),
    ...(historico ? (historico.comoLinea ? SOLO_LINEA : SOLO_HISTORICO) : []),
  ];
  let activo: "places" | "historic" | null = null;
  if (abierto && onCambiar) activo = "places";
  else if (historico?.abierto) activo = "historic";
  return (
    <MapNotchBar
      dict={dict}
      items={items}
      activeView={activo}
      onToggle={(id) => {
        if (id === "places") onCambiar?.(!abierto);
        else historico?.onCambiar(!historico.abierto);
      }}
    />
  );
}
