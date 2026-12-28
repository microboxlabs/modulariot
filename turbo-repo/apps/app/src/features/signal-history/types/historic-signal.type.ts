import { ConditionsAgg } from "@/features/symptoms/types/timeline";

export type HistoricSignal = {
  assetid: string;
  heading: number;
  location: string;
  speed: number;
  timestamp: string;
  tripid: string;
  distance: number;
  latitude: number;
  longitude: number;
  signal_description?: string | null;
  signal_detail?: "app" | "gps" | "unknown" | null;
  /** cuándo llegó a la plataforma (la hora del gateway); null si no se sabe */
  received_at?: string | null;
  /** segundos entre la hora GPS y su llegada; null si no se sabe */
  delay_s?: number | null;
};

export type HistoricTrip = {
  id: number;
  trip_id: string | null;
  route: string | null;
  departure: string | null;
  arrival: string | null;
  from?: [number, number];
  to?: [number, number];
};

export type HistoricTimeline = {
  // conditions_agg: [{…}]
  conditions_agg: ConditionsAgg[];
  end?: string;
  event_type?: string;
  icu_codes: number[];
  icu_conditions: string[];
  id: string;
  name: string;
  start?: string;
  trip_destination?: string;
  trip_destination_coordinates?: string;
  trip_end?: string;
  trip_id?: string;
  trip_origin?: string;
  trip_origin_coordinates?: string;
  trip_start?: string;
};

export type ResumedTimeline = {
  trip_id?: string;

  trip_start?: string;
  trip_end?: string;

  trip_origin?: string;
  trip_origin_coordinates?: string;

  trip_destination?: string;
  trip_destination_coordinates?: string;

  timeline_elements: HistoricTimeline[];
};

export type RouteState = {
  selectedRoute: { from: string | undefined; to: string | undefined } | null;
  setSelectedRoute: (
    route: { from: string | undefined; to: string | undefined } | null
  ) => void;
};
