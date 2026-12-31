import { describe, expect, it } from "vitest";
import {
  anclaDeFeature,
  anclaLugar,
  itemsDesdeFC,
  itemsTrayectos,
} from "./place-labels";

describe("place labels", () => {
  it("builds parent and child chips from the painted geofence polygons", () => {
    const fc = {
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          properties: {
            name: "geofence 1 de prueba",
            place_id: "park",
            inner: false,
            radius_m: 250,
            color: "#1C64F2",
          },
          geometry: {
            type: "Polygon" as const,
            coordinates: [
              [
                [-70.1, -33.1],
                [-69.9, -33.1],
                [-69.9, -32.9],
                [-70.1, -32.9],
                [-70.1, -33.1],
              ],
            ],
          },
        },
        {
          type: "Feature" as const,
          properties: {
            name: "Lote VIP",
            place_id: "lot",
            inner: true,
            parent_id: "park",
            radius_m: 40,
            color: "#E02424",
          },
          geometry: {
            type: "Polygon" as const,
            coordinates: [
              [
                [-70.01, -33.01],
                [-69.99, -33.01],
                [-69.99, -32.99],
                [-70.01, -32.99],
                [-70.01, -33.01],
              ],
            ],
          },
        },
      ],
    };
    const items = itemsDesdeFC(fc);
    expect(items.map((i) => i.name)).toEqual([
      "geofence 1 de prueba",
      "Lote VIP",
    ]);
    expect(items[0]).toMatchObject({
      inner: false,
      id: "park",
      radio_m: 250,
    });
    expect(items[1]).toMatchObject({
      inner: true,
      id: "lot",
      parentId: "park",
      radio_m: 40,
    });
  });

  it("anchors circles at the centre and polygons at the centroid", () => {
    expect(anclaLugar({ center: [1, 2], polygon: null })).toEqual([1, 2]);
    expect(
      anclaLugar({
        center: [9, 9],
        polygon: [
          [0, 0],
          [0, 2],
          [2, 2],
          [2, 0],
        ],
      })
    ).toEqual([1, 1]);
  });

  it.each([
    [
      "two points: between them, not at the end",
      [
        [-70, 0],
        [-71, 0],
      ],
      [0, -70.5],
    ],
    [
      "many points at one end: half the distance, not half the list",
      [
        [0, 0],
        [0.1, 0],
        [0.2, 0],
        [0.3, 0],
        [4, 0],
      ],
      [0, 2],
    ],
    [
      "a corner: along the path, not in a straight line",
      [
        [0, 0],
        [1, 0],
        [1, 3],
      ],
      [1, 1],
    ],
    [
      "every point in the same place",
      [
        [5, 5],
        [5, 5],
      ],
      [5, 5],
    ],
  ])(
    "anchors a route's badge halfway along it: %s",
    (_, coordinates, esperado) => {
      const ancla = anclaDeFeature({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates },
      });
      expect(ancla?.[0]).toBeCloseTo(esperado[0]!, 6);
      expect(ancla?.[1]).toBeCloseTo(esperado[1]!, 6);
    }
  );

  it("puts a route's badge in the middle of its line, marked as a route", () => {
    const [badge] = itemsTrayectos({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { place_id: "t1", name: "Ruta 68", icon: "ruta" },
          geometry: {
            type: "LineString",
            coordinates: [
              [-70, -33],
              [-70.5, -33.2],
              [-71, -33.4],
            ],
          },
        },
      ],
    });
    expect(badge).toMatchObject({
      id: "t1",
      name: "Ruta 68",
      icon: "ruta",
      trayectoId: "t1",
    });
    expect(badge?.ancla[0]).toBeCloseTo(-33.2, 2);
    expect(badge?.ancla[1]).toBeCloseTo(-70.5, 2);
  });
});
