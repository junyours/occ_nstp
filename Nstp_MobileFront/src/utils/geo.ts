import { acquireGPS } from "./gps";
// src/utils/geo.ts
import * as Location from "expo-location";

/** Distance between two lat/lng points in meters (Haversine). */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** GeoJSON polygon approximating a circle of `radiusM` meters around a point. */
export function circleFeature(
  lng: number,
  lat: number,
  radiusM: number,
  steps = 72,
) {
  const R = 6371000;
  const d = radiusM / R;
  const latR = (lat * Math.PI) / 180;
  const lngR = (lng * Math.PI) / 180;
  const ring: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const brng = (2 * Math.PI * i) / steps;
    const lat2 = Math.asin(
      Math.sin(latR) * Math.cos(d) +
        Math.cos(latR) * Math.sin(d) * Math.cos(brng),
    );
    const lng2 =
      lngR +
      Math.atan2(
        Math.sin(brng) * Math.sin(d) * Math.cos(latR),
        Math.cos(d) - Math.sin(latR) * Math.sin(lat2),
      );
    ring.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }

  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: { type: "Polygon" as const, coordinates: [ring] },
      },
    ],
  };
}

/** Map zoom level that fits a circle of `radiusM` comfortably on screen. */
export function zoomForRadius(
  radiusM: number,
  lat: number,
  screenWidthPx = 360,
): number {
  const metersPerPixelAtZoom0 = 156543.03392 * Math.cos((lat * Math.PI) / 180);
  const targetPx = screenWidthPx * 0.6; // circle diameter ≈ 60% of screen width
  const zoom = Math.log2((metersPerPixelAtZoom0 * targetPx) / (radiusM * 2));
  return Math.max(10, Math.min(19, zoom));
}

export interface BestFix {
  position: Location.LocationObject;
  accuracy: number | null; // meters (smaller = better)
}

/**
 * Watches GPS for up to `timeoutMs` and returns the most accurate reading.
 * Stops early once accuracy <= `targetAccuracy` meters.
 * Throws if permission is denied or no fix is obtained.
 */
export async function getBestPosition(
  opts: { targetAccuracy?: number; timeoutMs?: number } = {},
): Promise<BestFix> {
  const position = await acquireGPS({...opts,maxAcceptable:25});
  return {position,accuracy:position.coords.accuracy};
}
