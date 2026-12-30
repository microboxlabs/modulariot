import React from "react";
import type { SignalState } from "../utils/signal-state";

export interface Symptom {
  created_at: string;
  description: string | null;
  icu_code: number;
  symptom_id: number;
  symptom_name: string;
  symptom_type: string;
}

export interface MapPosition {
  longitude: number;
  latitude: number;
  /* rotation: number;
   state: string;
   licensePlate?: string;
   driver?: string;
   trip?: string; */
  assetid: string;
  /** The GPS database's live-position key; normalized to both aliases by useMapPositions. */
  asset_id?: string;
  /** The official name of the integration that sends the truck's signal. */
  gps_provider?: string | null;
  carrier_name: string;
  driver_name: string;
  engine_status: string;
  estimated_arrival_time: string | null;
  heading: number;
  is_moving: boolean;
  location: string;
  request_id: string;
  route: string;
  speed: number;
  symptoms_condition: number;
  start_time: string;
  timestamp: string;
  /** When the frame reached the platform, and how many seconds after its GPS time. */
  received_at?: string | null;
  delay_s?: number | null;
  /** The lost-signal detector's state of the asset, on the live map. */
  signal?: SignalState | null;
  /** Offline by `signal`: the pin is drawn gray. */
  lost_signal?: boolean;
  /** The frame reports the engine off: the pin is drawn gray with its normal face. */
  engine_off?: boolean;
  trip_id: string;
  symptoms: Symptom[];
  associate_symptoms: Symptom[];
  in_trip: boolean;
  type: string;
  owner: string | null;
  year: string | null;
  altitude: number;
  sensors: MapSensor;
  peripherals: null;
  events: null;
  status: string;
  telcom_iccid: string | null;
  telcom_imsi: string | null;
  telcom_operator: string;
  telcom_mcc: string | null;
  telcom_mnc: string | null;
  telcom_cell_id: string | null;
  telcom_lac: string | null;
  telcom_signal_strength: string | null;
  telcom_gps_provider: string;
  driver_id: string | null;
  driver_license_number: string | null;
  driver_contact_phone: string | null;
  driver_contact_email: string | null;
  co_driver_id: string | null;
  co_driver_name: string | null;
  co_driver_license_number: string | null;
  co_driver_contact_phone: string | null;
  co_driver_contact_email: string | null;
  client_id: string;
  data_validation_status: string | null;
  signal_quality_status: string | null;
  movement_status: string | null;
  symptom_condition: string | null;
  speed_limit_condition: number | null;
  signal_description?: string | null;
  signal_detail?: "app" | "gps" | "unknown" | null;
}

export interface PulsePropsInfo {
  properties: {
    icu_code: number;
    assetid: string;
    latitude: number;
    longitude: number;
    speed: number;
    timestamp: string;
    speed_limit: number;
  };
  geometry: {
    type: string;
    coordinates: [number, number];
  };
}

export interface PulseProps {
  properties: {
    id: number;
    coordinates: [number, number];
    status: string;
    color: string;
    icu_code: number;
    signal_description?: string | null;
  signal_detail?: "app" | "gps" | "unknown" | null;
  };
  geometry: {
    type: string;
    coordinates: [number, number];
  };
}

export interface MapPositionProperties {
  properties: {
    speed_limit_source?: string | null;
    speed_limit_zone?: string | null;
    lost_signal?: boolean;
    engine_off?: boolean;
    signal?: SignalState | null;
    associate_symptoms: any;
    symptoms_condition: boolean;
    longitude: number;
    latitude: number;
    gps_provider: string;
    /* rotation: number;
    state: string;
    licensePlate?: string;
    driver?: string;
    trip?: string; */
    speed_limit: number;
    id: string;
    type: string;
    owner: string | null;
    year: string | null;
    timestamp: string;
    location: string;
    altitude: number;
    speed: number;
    heading: number;
    sensors: MapSensor;
    peripherals: null;
    events: null;
    status: string;
    asset_id: string;
    assetid: string; //alias for asset_id TODO: remove unused field
    telcom_iccid: string | null;
    telcom_imsi: string | null;
    telcom_operator: string;
    telcom_mcc: string | null;
    telcom_mnc: string | null;
    telcom_cell_id: string | null;
    telcom_lac: string | null;
    telcom_signal_strength: string | null;
    telcom_gps_provider: string;
    driver_id: string | null;
    driver_name: string | null;
    driver_license_number: string | null;
    driver_contact_phone: string | null;
    driver_contact_email: string | null;
    co_driver_id: string | null;
    co_driver_name: string | null;
    co_driver_license_number: string | null;
    co_driver_contact_phone: string | null;
    co_driver_contact_email: string | null;
    trip_id: string;
    client_id: string;
    data_validation_status: string | null;
    signal_quality_status: string | null;
    movement_status: string | null;
    cluster: boolean;
  };
}

export interface MapResponse {
  data: MapPosition[];
}

export interface MapSensor {
  odometer: number | null;
  gyroscope: number | null;
  asset_load: number | null;
  acceleration: MapSensorAcceleration;
  engine_status: boolean;
}

export interface MapSensorAcceleration {
  x_axis: number;
  y_axis: number;
  z_axis: number;
  g_force: number | null;
}

export interface MapPositionResume {
  sections: MapSection[];
}

export interface MapSection {
  title: string;
  icon: React.ReactNode;
  items: MapItem[];
}

export interface MapItem {
  key: string;
  value: number;
}
