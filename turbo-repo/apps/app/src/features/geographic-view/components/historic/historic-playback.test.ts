import { describe, expect, it } from "vitest";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import {
  duracionHueco,
  esHueco,
  partirEnHuecos,
  posicionEn,
  pulsoAnterior,
  rumbo,
} from "./historic-playback";

function pulso(
  timestamp: string,
  longitude: number,
  latitude: number,
  speed = 50
): HistoricSignal {
  return {
    assetid: "AB12",
    heading: 0,
    location: "",
    speed,
    timestamp,
    tripid: "",
    distance: 0,
    latitude,
    longitude,
  };
}

const PULSOS = [
  pulso("2026-12-17T10:00:00Z", -70, -33),
  // one minute later, ~470 m east: no gap
  pulso("2026-12-17T10:01:00Z", -69.995, -33),
];
const TIEMPOS = PULSOS.map((p) => Date.parse(p.timestamp));

describe("historic playback", () => {
  it("finds the pulse at or before an instant", () => {
    expect(pulsoAnterior(TIEMPOS, TIEMPOS[0] - 1)).toBe(-1);
    expect(pulsoAnterior(TIEMPOS, TIEMPOS[0] + 1)).toBe(0);
    expect(pulsoAnterior(TIEMPOS, TIEMPOS[1])).toBe(1);
  });

  it("interpolates between pulses, facing the next one", () => {
    const medio = posicionEn(PULSOS, TIEMPOS, (TIEMPOS[0] + TIEMPOS[1]) / 2);
    expect(medio?.longitude).toBeCloseTo(-69.9975);
    expect(medio?.latitude).toBeCloseTo(-33);
    // eastward
    expect(medio?.heading).toBeCloseTo(90, 0);
  });

  it("stays on the last pulse after the end", () => {
    const fin = posicionEn(PULSOS, TIEMPOS, TIEMPOS[1] + 60_000);
    expect(fin?.longitude).toBe(-69.995);
  });

  it("measures the bearing clockwise from north", () => {
    expect(
      rumbo({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })
    ).toBeCloseTo(0);
    expect(
      rumbo({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: -1 })
    ).toBeCloseTo(270);
  });
});

describe("historic gaps", () => {
  const conHueco = [
    pulso("2026-12-17T10:00:00Z", -70, -33),
    pulso("2026-12-17T10:01:00Z", -70.001, -33),
    // 30 minutes without signal
    pulso("2026-12-17T10:31:00Z", -69.9, -33),
    pulso("2026-12-17T10:32:00Z", -69.899, -33),
  ];
  const tiempos = conHueco.map((p) => Date.parse(p.timestamp));

  it("splits the route where there was no signal", () => {
    const { tramos, huecos } = partirEnHuecos(conHueco, tiempos);
    expect(tramos).toHaveLength(2);
    expect(huecos).toHaveLength(1);
    expect(huecos[0].minutos).toBe(30);
  });

  it("keeps the truck on the last pulse during a gap", () => {
    const enHueco = posicionEn(conHueco, tiempos, tiempos[1] + 10 * 60000);
    expect(enHueco?.longitude).toBe(-70.001);
    expect(enHueco?.sinSenal).toBe(10);
  });

  it("counts only time: highway-speed steps are no gap", () => {
    expect(esHueco(0, 60_000, 5 * 60_000)).toBe(false);
    expect(esHueco(0, 6 * 60_000, 5 * 60_000)).toBe(true);
  });

  it("follows the organization's threshold", () => {
    // 30 minutes of silence is no gap with a 30-minute threshold
    const { huecos } = partirEnHuecos(conHueco, tiempos, 30 * 60_000);
    expect(huecos).toHaveLength(0);
  });

  it("formats gap durations", () => {
    expect(duracionHueco(23)).toBe("23 min");
    expect(duracionHueco(125)).toBe("2 h 05 min");
  });
});
